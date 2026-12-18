package com.ats.auth.api;

import com.ats.auth.AuthServiceApplication.ApiException;
import com.ats.auth.document.User;
import com.ats.auth.repository.UserRepository;
import com.ats.auth.service.AtsCleanupService;
import com.ats.auth.service.AuthHelper;
import com.ats.auth.service.EmailService;
import com.ats.auth.service.TokenService;
import jakarta.validation.Valid;
import jakarta.validation.constraints.Email;
import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.Size;
import lombok.RequiredArgsConstructor;
import org.springframework.http.HttpHeaders;
import org.springframework.http.HttpStatus;
import org.springframework.http.ResponseEntity;
import org.springframework.security.crypto.password.PasswordEncoder;
import org.springframework.web.bind.annotation.*;

import java.net.URI;
import java.time.Instant;
import java.time.LocalDateTime;
import java.util.Locale;
import java.util.UUID;

@RestController
@RequiredArgsConstructor
public class Me {

    private final UserRepository userRepository;
    private final PasswordEncoder passwordEncoder;
    private final AuthHelper authHelper;
    private final TokenService tokenService;
    private final AtsCleanupService atsCleanupService;
    private final EmailService emailService;

    public record UpdateAccountRequest(
            String password,

            @Email(message = "Invalid email format")
            String email,

            @Size(max = 100, message = "First name must be at most 100 characters")
            String firstName,

            @Size(max = 100, message = "Last name must be at most 100 characters")
            String lastName,

            @Size(max = 50, message = "Phone must be at most 50 characters")
            String phone,

            @Size(max = 150, message = "Location must be at most 150 characters")
            String location,

            @Size(max = 255, message = "LinkedIn URL must be at most 255 characters")
            String linkedinUrl,

            @Size(max = 255, message = "GitHub URL must be at most 255 characters")
            String githubUrl,

            @Size(max = 255, message = "Portfolio URL must be at most 255 characters")
            String portfolioUrl,

            String bio,

            @Size(max = 100, message = "Department must be at most 100 characters")
            String department,

            @Size(max = 100, message = "Job title must be at most 100 characters")
            String jobTitle
    ) {}

    public record DeleteAccountRequest(
            @NotBlank(message = "Password is required")
            String password
    ) {}

    public record AccountExportResponse(
            Instant exportedAt,
            UUID id,
            String email,
            String role,
            String firstName,
            String lastName,
            boolean emailVerified,
            String phone,
            String location,
            String linkedinUrl,
            String githubUrl,
            String portfolioUrl,
            String bio,
            String department,
            String jobTitle,
            boolean active,
            LocalDateTime lastLoginAt,
            LocalDateTime createdAt,
            LocalDateTime updatedAt
    ) {
        static AccountExportResponse from(User user) {
            return new AccountExportResponse(
                    Instant.now(),
                    user.getId(),
                    user.getEmail(),
                    user.getRole(),
                    user.getFirstName(),
                    user.getLastName(),
                    user.isEmailVerified(),
                    user.getPhone(),
                    user.getLocation(),
                    user.getLinkedinUrl(),
                    user.getGithubUrl(),
                    user.getPortfolioUrl(),
                    user.getBio(),
                    user.getDepartment(),
                    user.getJobTitle(),
                    user.isActive(),
                    user.getLastLoginAt(),
                    user.getCreatedAt(),
                    user.getUpdatedAt()
            );
        }
    }

    @GetMapping("/api/auth/me")
    public User getCurrentUser(
            @RequestHeader(value = "Authorization", required = false) String authHeader) {
        return authHelper.requireAuthenticatedUser(authHeader);
    }

    @GetMapping("/api/auth/me/export")
    public ResponseEntity<AccountExportResponse> exportCurrentUser(
            @RequestHeader(value = "Authorization", required = false) String authHeader) {
        User user = authHelper.requireAuthenticatedUser(authHeader);
        AccountExportResponse snapshot = AccountExportResponse.from(user);
        emailService.sendDataExportConfirmationEmail(user.getEmail(), user.getFirstName());
        return ResponseEntity.ok()
                .header(HttpHeaders.CACHE_CONTROL, "private, no-store")
                .body(snapshot);
    }

    @PatchMapping("/api/auth/me")
    public User updateCurrentUser(
            @RequestHeader(value = "Authorization", required = false) String authHeader,
            @Valid @RequestBody UpdateAccountRequest req) {

        User user = authHelper.requireAuthenticatedUser(authHeader);

        boolean emailChanged = false;
        if (req.email() != null && !req.email().isBlank()) {
            String newEmail = authHelper.normalizeEmail(req.email());
            if (!newEmail.equals(user.getEmail())) {
                if (req.password() == null || req.password().isBlank()) {
                    throw new ApiException(HttpStatus.BAD_REQUEST, "VALIDATION_FAILED", "Current password is required to change email");
                }
                if (!passwordEncoder.matches(req.password(), user.getPasswordHash())) {
                    throw new ApiException(HttpStatus.UNAUTHORIZED, "INVALID_CREDENTIALS", "Current password is incorrect");
                }
                authHelper.requireUniqueEmail(newEmail);
                user.setEmail(newEmail);
                user.setEmailVerified(false);
                emailChanged = true;
            }
        }

        if (req.firstName() != null) user.setFirstName(req.firstName().trim());
        if (req.lastName() != null) user.setLastName(req.lastName().trim());
        if (req.phone() != null) user.setPhone(req.phone().trim());
        if (req.location() != null) user.setLocation(req.location().trim());
        if (req.linkedinUrl() != null) user.setLinkedinUrl(validateUrl(req.linkedinUrl(), "LinkedIn URL", "linkedin.com", true));
        if (req.githubUrl() != null) user.setGithubUrl(validateUrl(req.githubUrl(), "GitHub URL", "github.com", false));
        if (req.portfolioUrl() != null) user.setPortfolioUrl(validateUrl(req.portfolioUrl(), "Portfolio URL", null, false));
        if (req.bio() != null) user.setBio(req.bio().trim());
        if (req.department() != null) user.setDepartment(req.department().trim());
        if (req.jobTitle() != null) user.setJobTitle(req.jobTitle().trim());

        User saved = userRepository.save(user);
        if (emailChanged) {
            authHelper.sendVerificationEmail(saved);
        }
        return saved;
    }

    @DeleteMapping("/api/auth/me")
    public ResponseEntity<String> deleteCurrentUser(
            @RequestHeader(value = "Authorization", required = false) String authHeader,
            @Valid @RequestBody DeleteAccountRequest req) {

        User user = authHelper.requireAuthenticatedUser(authHeader);

        if (!passwordEncoder.matches(req.password(), user.getPasswordHash())) {
            throw new ApiException(HttpStatus.UNAUTHORIZED, "INVALID_CREDENTIALS", "Current password is incorrect");
        }

        atsCleanupService.purgeUserData(user.getId());
        tokenService.revokeAllTokens(user.getId());
        userRepository.delete(user);
        emailService.sendAccountDeletedEmail(user.getEmail(), user.getFirstName());
        return ResponseEntity.ok()
                .header(HttpHeaders.SET_COOKIE, tokenService.clearRefreshCookie().toString())
                .body("User deleted successfully");
    }

    private String validateUrl(String raw, String label, String requiredDomain, boolean allowSubdomains) {
        String trimmed = raw.trim();
        if (trimmed.isEmpty()) return "";

        URI uri;
        try {
            uri = URI.create(trimmed);
        } catch (IllegalArgumentException ex) {
            throw new ApiException(HttpStatus.BAD_REQUEST, "VALIDATION_FAILED", label + " must be a valid URL");
        }

        String scheme = uri.getScheme();
        String host = uri.getHost();
        if (scheme == null
                || (!scheme.equalsIgnoreCase("http") && !scheme.equalsIgnoreCase("https"))
                || host == null
                || host.isBlank()) {
            throw new ApiException(HttpStatus.BAD_REQUEST, "VALIDATION_FAILED", label + " must start with http:// or https://");
        }

        if (requiredDomain != null) {
            String lowerHost = host.toLowerCase(Locale.ROOT);
            boolean matches = lowerHost.equals(requiredDomain)
                    || lowerHost.equals("www." + requiredDomain)
                    || (allowSubdomains && lowerHost.endsWith("." + requiredDomain));
            if (!matches) {
                throw new ApiException(HttpStatus.BAD_REQUEST, "VALIDATION_FAILED", label + " must be a " + requiredDomain + " URL");
            }
        }
        return trimmed;
    }
}
