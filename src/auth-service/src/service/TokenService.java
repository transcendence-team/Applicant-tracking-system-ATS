package com.ats.auth.service;

import com.ats.auth.AuthServiceApplication.ApiException;
import com.ats.auth.document.AuthToken;
import com.ats.auth.repository.AuthTokenRepository;
import lombok.RequiredArgsConstructor;
import org.springframework.http.HttpStatus;
import org.springframework.http.ResponseCookie;
import org.springframework.stereotype.Service;

import java.nio.charset.StandardCharsets;
import java.security.MessageDigest;
import java.security.NoSuchAlgorithmException;
import java.security.SecureRandom;
import java.time.Duration;
import java.time.Instant;
import java.util.Base64;
import java.util.HexFormat;
import java.util.UUID;

@Service
@RequiredArgsConstructor
public class TokenService {

    public static final String REFRESH_COOKIE_NAME = "refreshToken";
    private static final SecureRandom SECURE_RANDOM = new SecureRandom();

    private final AuthTokenRepository authTokenRepository;

    public String createToken(UUID userId, AuthToken.TokenType type, Duration ttl) {
        authTokenRepository.deleteByUserIdAndType(userId, type);
        return generateAndStoreToken(userId, type, ttl);
    }

    public String createRefreshToken(UUID userId, Duration ttl) {
        return generateAndStoreToken(userId, AuthToken.TokenType.REFRESH, ttl);
    }

    public ResponseCookie buildRefreshCookie(String rawToken, Duration ttl) {
        return ResponseCookie.from(REFRESH_COOKIE_NAME, rawToken)
                .httpOnly(true)
                .secure(true)
                .sameSite("Lax")
                .path("/")
                .maxAge(ttl)
                .build();
    }

    public ResponseCookie clearRefreshCookie() {
        return ResponseCookie.from(REFRESH_COOKIE_NAME, "")
                .httpOnly(true)
                .secure(true)
                .sameSite("Lax")
                .path("/")
                .maxAge(0)
                .build();
    }

    private String generateAndStoreToken(UUID userId, AuthToken.TokenType type, Duration ttl) {
        byte[] bytes = new byte[32];
        SECURE_RANDOM.nextBytes(bytes);
        String rawToken = Base64.getUrlEncoder().withoutPadding().encodeToString(bytes);

        String tokenHash = sha256(rawToken);
        authTokenRepository.save(new AuthToken(userId, tokenHash, type, Instant.now().plus(ttl)));

        return rawToken;
    }

    public UUID consumeToken(String rawToken, AuthToken.TokenType type) {
        return consumeToken(rawToken, type, HttpStatus.BAD_REQUEST);
    }

    public UUID consumeToken(String rawToken, AuthToken.TokenType type, HttpStatus invalidStatus) {
        if (rawToken == null || rawToken.isBlank()) {
            throw new ApiException(
                    invalidStatus,
                    "INVALID_OR_EXPIRED_TOKEN",
                    "Token is invalid or has expired"
            );
        }

        String tokenHash = sha256(rawToken);
        AuthToken token = authTokenRepository.findByTokenHashAndType(tokenHash, type);

        if (token == null || token.isUsed() || token.getExpiresAt().isBefore(Instant.now())) {
            throw new ApiException(
                    invalidStatus,
                    "INVALID_OR_EXPIRED_TOKEN",
                    "Token is invalid or has expired"
            );
        }

        token.setUsed(true);
        authTokenRepository.save(token);

        return token.getUserId();
    }

    public void revokeRefreshToken(String rawToken) {
        if (rawToken == null || rawToken.isBlank()) {
            return;
        }
        String tokenHash = sha256(rawToken);
        AuthToken token = authTokenRepository.findByTokenHashAndType(tokenHash, AuthToken.TokenType.REFRESH);
        if (token != null) {
            authTokenRepository.delete(token);
        }
    }

    public void revokeAllRefreshTokens(UUID userId) {
        authTokenRepository.deleteByUserIdAndType(userId, AuthToken.TokenType.REFRESH);
    }

    public void revokeAllTokens(UUID userId) {
        authTokenRepository.deleteByUserId(userId);
    }

    private String sha256(String value) {
        try {
            MessageDigest digest = MessageDigest.getInstance("SHA-256");
            byte[] hash = digest.digest(value.getBytes(StandardCharsets.UTF_8));
            return HexFormat.of().formatHex(hash);
        } catch (NoSuchAlgorithmException ex) {
            throw new IllegalStateException("SHA-256 algorithm not available", ex);
        }
    }
}
