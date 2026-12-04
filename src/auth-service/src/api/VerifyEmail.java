package com.ats.auth.api;

import com.ats.auth.AuthServiceApplication.ApiException;
import com.ats.auth.document.AuthToken;
import com.ats.auth.document.User;
import com.ats.auth.repository.UserRepository;
import com.ats.auth.service.EmailService;
import com.ats.auth.service.TokenService;
import jakarta.validation.Valid;
import jakarta.validation.constraints.Email;
import jakarta.validation.constraints.NotBlank;
import lombok.RequiredArgsConstructor;
import org.springframework.http.HttpStatus;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RestController;

import java.time.Duration;
import java.util.UUID;

@RestController
@RequiredArgsConstructor
public class VerifyEmail {

    private final UserRepository userRepository;
    private final TokenService tokenService;
    private final EmailService emailService;

    public record VerifyEmailRequest(
            @NotBlank(message = "Token is required")
            String token
    ) {}

    public record ResendVerificationRequest(
            @NotBlank(message = "Email is required")
            @Email(message = "Invalid email format")
            String email
    ) {}

    @PostMapping("/api/auth/verify-email")
    public String verifyEmail(@Valid @RequestBody VerifyEmailRequest req) {
        UUID userId = tokenService.consumeToken(req.token().trim(), AuthToken.TokenType.EMAIL_VERIFICATION);

        User user = userRepository.findById(userId)
                .orElseThrow(() -> new ApiException(
                        HttpStatus.NOT_FOUND,
                        "USER_NOT_FOUND",
                        "User not found"
                ));

        user.setEmailVerified(true);
        userRepository.save(user);

        return "Email verified successfully";
    }

    @PostMapping("/api/auth/resend-verification")
    public String resendVerification(@Valid @RequestBody ResendVerificationRequest req) {
        String email = req.email().trim().toLowerCase();
        User user = userRepository.findByEmail(email);

        if (user != null && user.isActive() && !user.isEmailVerified()) {
            String rawToken = tokenService.createToken(
                    user.getId(),
                    AuthToken.TokenType.EMAIL_VERIFICATION,
                    Duration.ofHours(24)
            );
            emailService.sendVerificationEmail(user.getEmail(), user.getFirstName(), rawToken);
        }

        return "If an unverified account exists for this email, a verification link has been sent";
    }
}
