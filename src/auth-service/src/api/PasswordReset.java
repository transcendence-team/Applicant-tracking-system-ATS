package com.ats.auth.api;

import com.ats.auth.document.AuthToken;
import com.ats.auth.document.User;
import com.ats.auth.repository.UserRepository;
import com.ats.auth.service.AuthHelper;
import com.ats.auth.service.TokenService;
import jakarta.validation.Valid;
import jakarta.validation.constraints.Email;
import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.Size;
import lombok.RequiredArgsConstructor;
import org.springframework.security.crypto.password.PasswordEncoder;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RestController;

import java.util.UUID;

@RestController
@RequiredArgsConstructor
public class PasswordReset {

    private final UserRepository userRepository;
    private final PasswordEncoder passwordEncoder;
    private final TokenService tokenService;
    private final AuthHelper authHelper;

    public record ForgotPasswordRequest(
            @NotBlank(message = "Email is required")
            @Email(message = "Invalid email format")
            String email
    ) {}

    public record ResetPasswordRequest(
            @NotBlank(message = "Token is required")
            String token,

            @NotBlank(message = "New password is required")
            @Size(min = 6, message = "New password must be at least 6 characters")
            String newPassword
    ) {}

    @PostMapping("/api/auth/forgot-password")
    public String forgotPassword(@Valid @RequestBody ForgotPasswordRequest req) {
        String email = authHelper.normalizeEmail(req.email());
        User user = userRepository.findByEmail(email);

        if (user != null && user.isActive()) {
            authHelper.sendPasswordResetEmail(user);
        }

        return "If an account exists for this email, a password reset link has been sent";
    }

    @PostMapping("/api/auth/reset-password")
    public String resetPassword(@Valid @RequestBody ResetPasswordRequest req) {
        UUID userId = tokenService.consumeToken(req.token().trim(), AuthToken.TokenType.PASSWORD_RESET);
        User user = authHelper.requireUserById(userId);
        authHelper.requireActive(user);

        user.setPasswordHash(passwordEncoder.encode(req.newPassword()));
        user.setEmailVerified(true);
        userRepository.save(user);
        tokenService.revokeAllRefreshTokens(user.getId());

        return "Password reset successfully";
    }
}
