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
import jakarta.validation.constraints.Size;
import lombok.RequiredArgsConstructor;
import org.springframework.http.HttpStatus;
import org.springframework.security.crypto.password.PasswordEncoder;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.ResponseStatus;
import org.springframework.web.bind.annotation.RestController;

import java.time.Duration;

@RestController
@RequiredArgsConstructor
public class Register {

    private final UserRepository userRepository;
    private final PasswordEncoder passwordEncoder;
    private final TokenService tokenService;
    private final EmailService emailService;

    public record RegisterRequest(
            @NotBlank(message = "First name is required")
            @Size(max = 100, message = "First name must be at most 100 characters")
            String firstName,

            @NotBlank(message = "Last name is required")
            @Size(max = 100, message = "Last name must be at most 100 characters")
            String lastName,

            @NotBlank(message = "Email is required")
            @Email(message = "Invalid email format")
            String email,

            @NotBlank(message = "Password is required")
            @Size(min = 6, message = "Password must be at least 6 characters")
            String password
    ) {}

    @PostMapping("/api/auth/register")
    @ResponseStatus(HttpStatus.CREATED)
    public String register(@Valid @RequestBody RegisterRequest req) {
        String email = req.email().trim().toLowerCase();
        if (userRepository.existsByEmail(email)) {
            throw new ApiException(
                    HttpStatus.CONFLICT,
                    "EMAIL_ALREADY_EXISTS",
                    "Email is already registered: " + email
            );
        }

        String hash = passwordEncoder.encode(req.password());
        String firstName = req.firstName().trim();
        String lastName = req.lastName().trim();
        User user = userRepository.save(new User(email, hash, "ROLE_APPLICANT", firstName, lastName));

        String rawToken = tokenService.createToken(
                user.getId(),
                AuthToken.TokenType.EMAIL_VERIFICATION,
                Duration.ofHours(24)
        );
        emailService.sendVerificationEmail(email, firstName, rawToken);

        return "User registered successfully";
    }
}
