package com.ats.auth.api;

import com.ats.auth.document.User;
import com.ats.auth.repository.UserRepository;
import com.ats.auth.service.AuthHelper;
import com.ats.auth.service.EmailService;
import jakarta.validation.Valid;
import jakarta.validation.constraints.Email;
import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.Pattern;
import jakarta.validation.constraints.Size;
import lombok.RequiredArgsConstructor;
import org.springframework.http.HttpStatus;
import org.springframework.security.crypto.password.PasswordEncoder;
import org.springframework.web.bind.annotation.*;

@RestController
@RequiredArgsConstructor
public class CreateUser {

    private final UserRepository userRepository;
    private final PasswordEncoder passwordEncoder;
    private final AuthHelper authHelper;
    private final EmailService emailService;

    public record CreateUserRequest(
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
            String password,

            @NotBlank(message = "Role is required")
            @Pattern(
                regexp = "ROLE_APPLICANT|ROLE_HR|ROLE_ADMIN",
                message = "Role must be ROLE_APPLICANT, ROLE_HR, or ROLE_ADMIN"
            )
            String role
    ) {}

    @PostMapping("/api/auth/create-user")
    @ResponseStatus(HttpStatus.CREATED)
    public String createUser(
            @RequestHeader(value = "Authorization", required = false) String authHeader,
            @Valid @RequestBody CreateUserRequest req) {

        authHelper.requireAdmin(authHeader);

        String email = authHelper.normalizeEmail(req.email());
        authHelper.requireUniqueEmail(email);

        String hash = passwordEncoder.encode(req.password());
        String firstName = req.firstName().trim();
        String lastName = req.lastName().trim();
        User user = new User(email, hash, req.role(), firstName, lastName);
        user.setEmailVerified(true);
        userRepository.save(user);

        emailService.sendAdminCreatedAccountEmail(email, firstName, req.role(), req.password());

        return "User created successfully with role: " + req.role();
    }
}
