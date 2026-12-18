package com.ats.auth.api;

import com.ats.auth.AuthServiceApplication.ApiException;
import com.ats.auth.document.User;
import com.ats.auth.repository.UserRepository;
import com.ats.auth.service.AuthHelper;
import com.ats.auth.service.EmailService;
import com.fasterxml.jackson.annotation.JsonIgnoreProperties;
import com.fasterxml.jackson.annotation.JsonProperty;
import jakarta.validation.Valid;
import jakarta.validation.constraints.NotBlank;
import lombok.RequiredArgsConstructor;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.http.HttpHeaders;
import org.springframework.http.HttpStatus;
import org.springframework.http.MediaType;
import org.springframework.http.ResponseEntity;
import org.springframework.security.crypto.password.PasswordEncoder;
import org.springframework.util.LinkedMultiValueMap;
import org.springframework.util.MultiValueMap;
import org.springframework.web.bind.annotation.*;
import org.springframework.web.client.RestClient;
import org.springframework.web.client.RestClientException;
import org.springframework.web.util.UriComponentsBuilder;

import java.security.SecureRandom;
import java.time.LocalDateTime;

@RestController
@RequiredArgsConstructor
public class OAuth42 {

    private static final String PASSWORD_CHARS = "ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz23456789";
    private static final SecureRandom SECURE_RANDOM = new SecureRandom();

    private final UserRepository userRepository;
    private final PasswordEncoder passwordEncoder;
    private final EmailService emailService;
    private final AuthHelper authHelper;
    private final RestClient restClient = RestClient.create();

    @Value("${oauth.ft.client-id}")
    private String clientId;

    @Value("${oauth.ft.client-secret}")
    private String clientSecret;

    @Value("${oauth.ft.redirect-uri}")
    private String redirectUri;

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
        requireConfigured();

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
    public ResponseEntity<Login.LoginResponse> loginWith42(@Valid @RequestBody OAuth42Request req) {
        requireConfigured();

        IntraUserProfile profile = fetchIntraProfile(req.code());

        String email = authHelper.normalizeEmail(profile.email());
        User user = userRepository.findByEmail(email);

        if (user == null) {
            String tempPassword = generateRandomPassword(12);
            String hash = passwordEncoder.encode(tempPassword);
            user = new User(email, hash, "ROLE_APPLICANT", profile.firstName(), profile.lastName());
            user.setEmailVerified(true);
            emailService.sendRandomPasswordForOAuth(email, profile.firstName(), tempPassword);
        } else {
            authHelper.requireActive(user);
        }

        user.setLastLoginAt(LocalDateTime.now());
        userRepository.save(user);

        return authHelper.issueSessionResponse(user);
    }

    private void requireConfigured() {
        if (clientId == null || clientId.isBlank()
                || clientSecret == null || clientSecret.isBlank()
                || redirectUri == null || redirectUri.isBlank()) {
            throw new ApiException(
                    HttpStatus.SERVICE_UNAVAILABLE,
                    "OAUTH_NOT_CONFIGURED",
                    "42 Intra login is not configured on this server."
            );
        }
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
}
