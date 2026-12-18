package com.ats.auth.service;

import com.ats.auth.AuthServiceApplication;
import com.ats.auth.AuthServiceApplication.ApiException;
import com.ats.auth.AuthServiceApplication.ErrorResponse;
import com.ats.auth.api.Login;
import com.ats.auth.document.AuthToken;
import com.ats.auth.document.User;
import com.ats.auth.repository.UserRepository;
import io.jsonwebtoken.Claims;
import io.jsonwebtoken.Jwts;
import lombok.RequiredArgsConstructor;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.http.HttpHeaders;
import org.springframework.http.HttpStatus;
import org.springframework.http.ResponseCookie;
import org.springframework.http.ResponseEntity;
import org.springframework.stereotype.Service;

import java.security.PrivateKey;
import java.security.PublicKey;
import java.time.Duration;
import java.util.Date;
import java.util.UUID;

@Service
@RequiredArgsConstructor
public class AuthHelper {

    private static final Duration EMAIL_VERIFICATION_TTL = Duration.ofHours(24);
    private static final Duration PASSWORD_RESET_TTL = Duration.ofMinutes(30);

    private final UserRepository userRepository;
    private final TokenService tokenService;
    private final EmailService emailService;
    private final PrivateKey jwtPrivateKey;
    private final PublicKey jwtPublicKey;

    @Value("${jwt.expiration-ms}")
    private long expirationMs;

    @Value("${jwt.refresh-expiration-ms}")
    private long refreshExpirationMs;

    public String normalizeEmail(String email) {
        return email.trim().toLowerCase();
    }

    public void requireUniqueEmail(String normalizedEmail) {
        if (userRepository.existsByEmail(normalizedEmail)) {
            throw new ApiException(
                    HttpStatus.CONFLICT,
                    "EMAIL_ALREADY_EXISTS",
                    "Email is already registered: " + normalizedEmail
            );
        }
    }

    public Claims verifyToken(String authHeader) {
        return AuthServiceApplication.verifyToken(authHeader, jwtPublicKey);
    }

    public Claims requireAdmin(String authHeader) {
        Claims claims = verifyToken(authHeader);
        if (!"ROLE_ADMIN".equals(claims.get("role", String.class))) {
            throw new ApiException(
                    HttpStatus.FORBIDDEN,
                    "FORBIDDEN",
                    "Admin privileges required"
            );
        }
        return claims;
    }

    public Claims requireStaff(String authHeader) {
        Claims claims = verifyToken(authHeader);
        String role = claims.get("role", String.class);
        if (!"ROLE_ADMIN".equals(role) && !"ROLE_HR".equals(role)) {
            throw new ApiException(
                    HttpStatus.FORBIDDEN,
                    "FORBIDDEN",
                    "HR or admin privileges required"
            );
        }
        return claims;
    }

    public User requireUserById(UUID userId) {
        return userRepository.findById(userId)
                .orElseThrow(() -> new ApiException(
                        HttpStatus.NOT_FOUND,
                        "USER_NOT_FOUND",
                        "User not found"
                ));
    }

    public User requireAuthenticatedUser(String authHeader) {
        Claims claims = verifyToken(authHeader);
        UUID userId;
        try {
            userId = UUID.fromString(claims.getSubject());
        } catch (IllegalArgumentException | NullPointerException ex) {
            throw new ApiException(HttpStatus.UNAUTHORIZED, "UNAUTHORIZED", "Missing or invalid token");
        }
        return requireUserById(userId);
    }

    public void requireActive(User user) {
        if (!user.isActive()) {
            throw new ApiException(
                    HttpStatus.FORBIDDEN,
                    "ACCOUNT_DISABLED",
                    "This user account has been disabled"
            );
        }
    }

    public String generateAccessToken(User user) {
        long now = System.currentTimeMillis();
        return Jwts.builder()
                .subject(user.getId().toString())
                .claim("email", user.getEmail())
                .claim("role", user.getRole())
                .claim("firstName", user.getFirstName())
                .claim("lastName", user.getLastName())
                .issuedAt(new Date(now))
                .expiration(new Date(now + expirationMs))
                .signWith(jwtPrivateKey, Jwts.SIG.RS256)
                .compact();
    }

    public ResponseCookie issueRefreshCookie(User user) {
        Duration refreshTtl = Duration.ofMillis(refreshExpirationMs);
        String rawRefreshToken = tokenService.createRefreshToken(user.getId(), refreshTtl);
        return tokenService.buildRefreshCookie(rawRefreshToken, refreshTtl);
    }

    public ResponseEntity<Login.LoginResponse> issueSessionResponse(User user) {
        String accessToken = generateAccessToken(user);
        ResponseCookie refreshCookie = issueRefreshCookie(user);

        return ResponseEntity.ok()
                .header(HttpHeaders.SET_COOKIE, refreshCookie.toString())
                .body(new Login.LoginResponse(accessToken, "Bearer", expirationMs / 1000));
    }

    public ResponseEntity<ErrorResponse> clearRefreshCookieError(HttpStatus status, String code, String message) {
        return ResponseEntity.status(status)
                .header(HttpHeaders.SET_COOKIE, tokenService.clearRefreshCookie().toString())
                .body(new ErrorResponse(code, message));
    }

    public void sendVerificationEmail(User user) {
        String rawToken = tokenService.createToken(
                user.getId(),
                AuthToken.TokenType.EMAIL_VERIFICATION,
                EMAIL_VERIFICATION_TTL
        );
        emailService.sendVerificationEmail(user.getEmail(), user.getFirstName(), rawToken);
    }

    public void sendPasswordResetEmail(User user) {
        String rawToken = tokenService.createToken(
                user.getId(),
                AuthToken.TokenType.PASSWORD_RESET,
                PASSWORD_RESET_TTL
        );
        emailService.sendPasswordResetEmail(user.getEmail(), user.getFirstName(), rawToken);
    }
}
