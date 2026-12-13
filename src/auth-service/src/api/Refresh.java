package com.ats.auth.api;

import com.ats.auth.AuthServiceApplication.ApiException;
import com.ats.auth.AuthServiceApplication.ErrorResponse;
import com.ats.auth.document.AuthToken;
import com.ats.auth.document.User;
import com.ats.auth.repository.UserRepository;
import com.ats.auth.service.TokenService;
import io.jsonwebtoken.Jwts;
import lombok.RequiredArgsConstructor;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.http.HttpHeaders;
import org.springframework.http.HttpStatus;
import org.springframework.http.ResponseCookie;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.CookieValue;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RestController;

import java.security.PrivateKey;
import java.time.Duration;
import java.util.Date;
import java.util.UUID;

@RestController
@RequiredArgsConstructor
public class Refresh {

    private final UserRepository userRepository;
    private final TokenService tokenService;
    private final PrivateKey jwtPrivateKey;

    @Value("${jwt.expiration-ms}")
    private long expirationMs;

    @Value("${jwt.refresh-expiration-ms}")
    private long refreshExpirationMs;

    @PostMapping("/api/auth/refresh")
    public ResponseEntity<?> refresh(
            @CookieValue(name = TokenService.REFRESH_COOKIE_NAME, required = false) String refreshToken) {

        if (refreshToken == null || refreshToken.isBlank()) {
            return ResponseEntity.status(HttpStatus.UNAUTHORIZED)
                    .header(HttpHeaders.SET_COOKIE, tokenService.clearRefreshCookie().toString())
                    .body(new ErrorResponse("UNAUTHORIZED", "Refresh token is missing"));
        }

        UUID userId;
        try {
            userId = tokenService.consumeToken(refreshToken, AuthToken.TokenType.REFRESH, HttpStatus.UNAUTHORIZED);
        } catch (ApiException ex) {
            return ResponseEntity.status(HttpStatus.UNAUTHORIZED)
                    .header(HttpHeaders.SET_COOKIE, tokenService.clearRefreshCookie().toString())
                    .body(new ErrorResponse("INVALID_OR_EXPIRED_TOKEN", ex.getMessage()));
        }

        User user = userRepository.findById(userId).orElse(null);
        if (user == null) {
            return ResponseEntity.status(HttpStatus.UNAUTHORIZED)
                    .header(HttpHeaders.SET_COOKIE, tokenService.clearRefreshCookie().toString())
                    .body(new ErrorResponse("UNAUTHORIZED", "User not found"));
        }

        if (!user.isActive()) {
            tokenService.revokeAllRefreshTokens(user.getId());
            return ResponseEntity.status(HttpStatus.FORBIDDEN)
                    .header(HttpHeaders.SET_COOKIE, tokenService.clearRefreshCookie().toString())
                    .body(new ErrorResponse("ACCOUNT_DISABLED", "This user account has been disabled"));
        }

        long now = System.currentTimeMillis();
        String accessToken = Jwts.builder()
                .subject(user.getId().toString())
                .claim("email", user.getEmail())
                .claim("role", user.getRole())
                .claim("firstName", user.getFirstName())
                .claim("lastName", user.getLastName())
                .issuedAt(new Date(now))
                .expiration(new Date(now + expirationMs))
                .signWith(jwtPrivateKey, Jwts.SIG.RS256)
                .compact();

        Duration refreshTtl = Duration.ofMillis(refreshExpirationMs);
        String newRefreshToken = tokenService.createRefreshToken(user.getId(), refreshTtl);
        ResponseCookie refreshCookie = tokenService.buildRefreshCookie(newRefreshToken, refreshTtl);

        return ResponseEntity.ok()
                .header(HttpHeaders.SET_COOKIE, refreshCookie.toString())
                .body(new Login.LoginResponse(accessToken, "Bearer", expirationMs / 1000));
    }

    @PostMapping("/api/auth/logout")
    public ResponseEntity<String> logout(
            @CookieValue(name = TokenService.REFRESH_COOKIE_NAME, required = false) String refreshToken) {

        tokenService.revokeRefreshToken(refreshToken);

        return ResponseEntity.ok()
                .header(HttpHeaders.SET_COOKIE, tokenService.clearRefreshCookie().toString())
                .body("Logged out successfully");
    }
}
