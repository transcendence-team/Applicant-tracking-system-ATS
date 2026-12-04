package com.ats.auth;

import com.ats.auth.AuthServiceApplication.ApiException;
import com.fasterxml.jackson.annotation.JsonIgnoreProperties;
import com.fasterxml.jackson.annotation.JsonProperty;
import io.jsonwebtoken.Jwts;
import jakarta.validation.Valid;
import jakarta.validation.constraints.NotBlank;
import lombok.RequiredArgsConstructor;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.http.HttpHeaders;
import org.springframework.http.HttpStatus;
import org.springframework.http.MediaType;
import org.springframework.mail.SimpleMailMessage;
import org.springframework.mail.javamail.JavaMailSender;
import org.springframework.security.crypto.password.PasswordEncoder;
import org.springframework.util.LinkedMultiValueMap;
import org.springframework.util.MultiValueMap;
import org.springframework.web.bind.annotation.*;
import org.springframework.web.client.RestClient;
import org.springframework.web.client.RestClientException;
import org.springframework.web.util.UriComponentsBuilder;

import java.security.PrivateKey;
import java.security.SecureRandom;
import java.time.LocalDateTime;
import java.util.Date;
import java.util.concurrent.CompletableFuture;

@RestController
@RequiredArgsConstructor
public class OAuth42 {

    private static final Logger log = LoggerFactory.getLogger(OAuth42.class);
    private static final String PASSWORD_CHARS = "ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz23456789";
    private static final SecureRandom SECURE_RANDOM = new SecureRandom();

    private final UserRepository userRepository;
    private final PasswordEncoder passwordEncoder;
    private final PrivateKey jwtPrivateKey;
    private final JavaMailSender mailSender;
    private final RestClient restClient = RestClient.create();

    @Value("${oauth.ft.client-id}")
    private String clientId;

    @Value("${oauth.ft.client-secret}")
    private String clientSecret;

    @Value("${oauth.ft.redirect-uri}")
    private String redirectUri;

    @Value("${jwt.expiration-ms}")
    private long expirationMs;

    @Value("${spring.mail.username:}")
    private String mailUsername;

    public record OAuth42Request(
            @NotBlank(message = "Authorization code is required")
            String code
    ) {}

    public record AuthorizeUrlResponse(String url) {}

    @JsonIgnoreProperties(ignoreUnknown = true)
    private record TokenResponse(@JsonProperty("access_token") String accessToken) {}

    @JsonIgnoreProperties(ignoreUnknown = true)
    private record IntraUserProfile(
            String email,
            @JsonProperty("first_name") String firstName,
            @JsonProperty("last_name") String lastName
    ) {}

    @GetMapping("/api/auth/oauth/42")
    public AuthorizeUrlResponse getAuthorizeUrl() {
        String url = UriComponentsBuilder
                .fromUriString("https://api.intra.42.fr/oauth/authorize")
                .queryParam("client_id", clientId)
                .queryParam("redirect_uri", redirectUri)
                .queryParam("response_type", "code")
                .queryParam("scope", "public")
                .build()
                .encode()
                .toUriString();

        return new AuthorizeUrlResponse(url);
    }

    @PostMapping("/api/auth/oauth/42")
    public Login.LoginResponse loginWith42(@Valid @RequestBody OAuth42Request req) {
        IntraUserProfile profile = fetchIntraProfile(req.code());

        String email = profile.email().trim().toLowerCase();
        User user = userRepository.findByEmail(email);

        if (user == null) {
            String tempPassword = generateRandomPassword(12);
            String hash = passwordEncoder.encode(tempPassword);
            user = new User(email, hash, "ROLE_APPLICANT", profile.firstName(), profile.lastName());
            user.setEmailVerified(true);
            sendWelcomeEmail(email, profile.firstName(), tempPassword);
        } else if (!user.isActive()) {
            throw new ApiException(
                    HttpStatus.FORBIDDEN,
                    "ACCOUNT_DISABLED",
                    "This user account has been disabled"
            );
        }

        user.setLastLoginAt(LocalDateTime.now());
        userRepository.save(user);

        long now = System.currentTimeMillis();
        String token = Jwts.builder()
                .subject(user.getId().toString())
                .claim("email", user.getEmail())
                .claim("role", user.getRole())
                .claim("firstName", user.getFirstName())
                .claim("lastName", user.getLastName())
                .issuedAt(new Date(now))
                .expiration(new Date(now + expirationMs))
                .signWith(jwtPrivateKey, Jwts.SIG.RS256)
                .compact();

        return new Login.LoginResponse(token, "Bearer", expirationMs / 1000);
    }

    private IntraUserProfile fetchIntraProfile(String code) {
        try {
            MultiValueMap<String, String> formData = new LinkedMultiValueMap<>();
            formData.add("grant_type", "authorization_code");
            formData.add("client_id", clientId);
            formData.add("client_secret", clientSecret);
            formData.add("code", code);
            formData.add("redirect_uri", redirectUri);

            TokenResponse tokenRes = restClient.post()
                    .uri("https://api.intra.42.fr/oauth/token")
                    .contentType(MediaType.APPLICATION_FORM_URLENCODED)
                    .body(formData)
                    .retrieve()
                    .body(TokenResponse.class);

            if (tokenRes == null || tokenRes.accessToken() == null) {
                throw new ApiException(HttpStatus.UNAUTHORIZED, "OAUTH_FAILED", "Invalid 42 token response");
            }

            IntraUserProfile profile = restClient.get()
                    .uri("https://api.intra.42.fr/v2/me")
                    .header(HttpHeaders.AUTHORIZATION, "Bearer " + tokenRes.accessToken())
                    .retrieve()
                    .body(IntraUserProfile.class);

            if (profile == null || profile.email() == null) {
                throw new ApiException(HttpStatus.UNAUTHORIZED, "OAUTH_FAILED", "Could not retrieve 42 profile");
            }

            return profile;
        } catch (RestClientException ex) {
            throw new ApiException(
                    HttpStatus.UNAUTHORIZED,
                    "OAUTH_FAILED",
                    "Failed to authenticate with 42 Intra"
            );
        }
    }

    private String generateRandomPassword(int length) {
        StringBuilder sb = new StringBuilder(length);
        for (int i = 0; i < length; i++) {
            sb.append(PASSWORD_CHARS.charAt(SECURE_RANDOM.nextInt(PASSWORD_CHARS.length())));
        }
        return sb.toString();
    }

    private void sendWelcomeEmail(String toEmail, String firstName, String tempPassword) {
        if (mailUsername == null || mailUsername.isBlank()) {
            log.warn("MAIL_USERNAME not configured; skipping welcome email for {}", toEmail);
            return;
        }
        CompletableFuture.runAsync(() -> {
            try {
                SimpleMailMessage msg = new SimpleMailMessage();
                msg.setFrom(mailUsername);
                msg.setTo(toEmail);
                msg.setSubject("Welcome to ATS — Your Temporary Password");
                msg.setText("Hi " + firstName + ",\n\n"
                        + "Your ATS account was created via 42 Intra.\n"
                        + "Temporary password: " + tempPassword + "\n\n"
                        + "You can sign in anytime using 42 Intra, or sign in with your email (" + toEmail + ") "
                        + "and this password — and change it whenever you like in your account settings.");
                mailSender.send(msg);
            } catch (Exception ex) {
                log.error("Failed to send welcome email to {}: {}", toEmail, ex.getMessage());
            }
        });
    }
}
