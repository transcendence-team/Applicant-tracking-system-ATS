package com.ats.auth.api;

import com.ats.auth.AuthServiceApplication;
import com.ats.auth.AuthServiceApplication.ApiException;
import com.ats.auth.document.User;
import com.ats.auth.repository.UserRepository;
import io.jsonwebtoken.Claims;
import jakarta.validation.Valid;
import jakarta.validation.constraints.Pattern;
import lombok.RequiredArgsConstructor;
import org.springframework.http.HttpStatus;
import org.springframework.web.bind.annotation.*;

import java.security.PublicKey;
import java.time.LocalDateTime;
import java.util.List;
import java.util.Map;
import java.util.UUID;

@RestController
@RequiredArgsConstructor
public class AccountManagement {

    private final UserRepository userRepository;
    private final PublicKey jwtPublicKey;

    public record AdminUpdateUserRequest(
            @Pattern(
                regexp = "ROLE_APPLICANT|ROLE_HR|ROLE_ADMIN",
                message = "Role must be ROLE_APPLICANT, ROLE_HR, or ROLE_ADMIN"
            )
            String role,
            Boolean active,
            String department,
            String jobTitle
    ) {}

    private void requireAdmin(String authHeader) {
        Claims claims = AuthServiceApplication.verifyToken(authHeader, jwtPublicKey);
        String role = claims.get("role", String.class);
        if (!"ROLE_ADMIN".equals(role)) {
            throw new ApiException(HttpStatus.FORBIDDEN, "FORBIDDEN", "Admin privileges required");
        }
    }

    public record AccountStats(
            long total, Map<String, Long> byRole, long verified, long unverified,
            long active, long disabled, long recentRegistrations, long recentLogins, int days) {}

    @GetMapping("/api/auth/stats")
    public AccountStats accountStats(
            @RequestHeader(value = "Authorization", required = false) String authHeader,
            @RequestParam(defaultValue = "30") int days) {
        String role = AuthServiceApplication.verifyToken(authHeader, jwtPublicKey).get("role", String.class);
        if (!"ROLE_HR".equals(role) && !"ROLE_ADMIN".equals(role)) {
            throw new ApiException(HttpStatus.FORBIDDEN, "FORBIDDEN", "HR or admin access is required");
        }
        if (days < 1 || days > 90) {
            throw new ApiException(HttpStatus.BAD_REQUEST, "VALIDATION_FAILED", "days must be from 1 to 90");
        }

        LocalDateTime since = LocalDateTime.now().minusDays(days);
        long total = userRepository.count();
        long verified = userRepository.countByEmailVerifiedTrue();
        long disabled = userRepository.countByActiveFalse();
        return new AccountStats(total, Map.of(
                "ROLE_APPLICANT", userRepository.countByRole("ROLE_APPLICANT"),
                "ROLE_HR", userRepository.countByRole("ROLE_HR"),
                "ROLE_ADMIN", userRepository.countByRole("ROLE_ADMIN")),
                verified, total - verified, total - disabled, disabled,
                userRepository.countByCreatedAtGreaterThanEqual(since),
                userRepository.countByLastLoginAtGreaterThanEqual(since), days);
    }

    @GetMapping("/api/auth/users")
    public List<User> listUsers(
            @RequestHeader(value = "Authorization", required = false) String authHeader) {
        requireAdmin(authHeader);
        return userRepository.findAll();
    }

    @GetMapping("/api/auth/users/{id}")
    public User getUserById(
            @RequestHeader(value = "Authorization", required = false) String authHeader,
            @PathVariable UUID id) {
        Claims claims = AuthServiceApplication.verifyToken(authHeader, jwtPublicKey);
        String callerRole = claims.get("role", String.class);
        String callerSub = claims.getSubject();

        if (!"ROLE_ADMIN".equals(callerRole) && !"ROLE_HR".equals(callerRole) && !id.toString().equals(callerSub)) {
            throw new ApiException(HttpStatus.FORBIDDEN, "FORBIDDEN", "Insufficient permissions to view this user");
        }

        User user = userRepository.findById(id).orElse(null);
        if (user == null) {
            throw new ApiException(HttpStatus.NOT_FOUND, "USER_NOT_FOUND", "User not found");
        }

        return user;
    }

    @PatchMapping("/api/auth/users/{id}")
    public User updateUserAccount(
            @RequestHeader(value = "Authorization", required = false) String authHeader,
            @PathVariable UUID id,
            @Valid @RequestBody AdminUpdateUserRequest req) {
        requireAdmin(authHeader);

        User user = userRepository.findById(id).orElse(null);
        if (user == null) {
            throw new ApiException(HttpStatus.NOT_FOUND, "USER_NOT_FOUND", "User not found");
        }

        if (req.role() != null) user.setRole(req.role());
        if (req.active() != null) user.setActive(req.active());
        if (req.department() != null) user.setDepartment(req.department().trim());
        if (req.jobTitle() != null) user.setJobTitle(req.jobTitle().trim());

        return userRepository.save(user);
    }

    @DeleteMapping("/api/auth/users/{id}")
    public String deleteUserAccount(
            @RequestHeader(value = "Authorization", required = false) String authHeader,
            @PathVariable UUID id) {
        requireAdmin(authHeader);

        User user = userRepository.findById(id).orElse(null);
        if (user == null) {
            throw new ApiException(HttpStatus.NOT_FOUND, "USER_NOT_FOUND", "User not found");
        }

        userRepository.delete(user);
        return "User deleted successfully";
    }
}
