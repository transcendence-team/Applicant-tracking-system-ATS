package com.ats.auth.api;

import com.ats.auth.AuthServiceApplication.ApiException;
import com.ats.auth.document.AuthToken;
import com.ats.auth.document.User;
import com.ats.auth.repository.UserRepository;
import com.ats.auth.service.AuthHelper;
import com.ats.auth.service.TokenService;
import lombok.RequiredArgsConstructor;
import org.springframework.http.HttpHeaders;
import org.springframework.http.HttpStatus;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.CookieValue;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RestController;

import java.util.UUID;

@RestController
@RequiredArgsConstructor
public class Refresh {

    private final UserRepository userRepository;
    private final TokenService tokenService;
    private final AuthHelper authHelper;

    @PostMapping("/api/auth/refresh")
    public ResponseEntity<?> refresh(
            @CookieValue(name = TokenService.REFRESH_COOKIE_NAME, required = false) String refreshToken) {

        if (refreshToken == null || refreshToken.isBlank()) {
            return authHelper.clearRefreshCookieError(
                    HttpStatus.UNAUTHORIZED,
                    "UNAUTHORIZED",
                    "Refresh token is missing"
            );
        }

        UUID userId;
        try {
            userId = tokenService.consumeToken(refreshToken, AuthToken.TokenType.REFRESH, HttpStatus.UNAUTHORIZED);
        } catch (ApiException ex) {
            return authHelper.clearRefreshCookieError(
                    HttpStatus.UNAUTHORIZED,
                    "INVALID_OR_EXPIRED_TOKEN",
                    ex.getMessage()
            );
        }

        User user = userRepository.findById(userId).orElse(null);
        if (user == null) {
            return authHelper.clearRefreshCookieError(
                    HttpStatus.UNAUTHORIZED,
                    "UNAUTHORIZED",
                    "User not found"
            );
        }

        if (!user.isActive()) {
            tokenService.revokeAllRefreshTokens(user.getId());
            return authHelper.clearRefreshCookieError(
                    HttpStatus.FORBIDDEN,
                    "ACCOUNT_DISABLED",
                    "This user account has been disabled"
            );
        }

        return authHelper.issueSessionResponse(user);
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
