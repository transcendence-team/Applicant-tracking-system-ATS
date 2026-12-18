package com.ats.auth.api;

import com.ats.auth.AuthServiceApplication.ApiException;
import com.ats.auth.document.User;
import com.ats.auth.repository.UserRepository;
import com.ats.auth.service.AtsCleanupService;
import com.ats.auth.service.AuthHelper;
import com.ats.auth.service.EmailService;
import com.ats.auth.service.TokenService;
import io.jsonwebtoken.Claims;
import jakarta.validation.Valid;
import jakarta.validation.constraints.Pattern;
import lombok.RequiredArgsConstructor;
import org.springframework.http.HttpStatus;
import org.springframework.web.bind.annotation.*;

import java.util.List;
import java.util.UUID;

@RestController
@RequiredArgsConstructor
public class AccountManagement {

    private final UserRepository userRepository;
    private final AuthHelper authHelper;
    private final TokenService tokenService;
    private final AtsCleanupService atsCleanupService;
    private final EmailService emailService;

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

    @GetMapping("/api/auth/users")
    public List<User> listUsers(
            @RequestHeader(value = "Authorization", required = false) String authHeader) {
        authHelper.requireAdmin(authHeader);
        return userRepository.findAll();
    }

    @GetMapping("/api/auth/users/{id}")
    public User getUserById(
            @RequestHeader(value = "Authorization", required = false) String authHeader,
            @PathVariable UUID id) {
        Claims claims = authHelper.verifyToken(authHeader);
        String callerRole = claims.get("role", String.class);
        String callerSub = claims.getSubject();

        if (!"ROLE_ADMIN".equals(callerRole) && !"ROLE_HR".equals(callerRole) && !id.toString().equals(callerSub)) {
            throw new ApiException(HttpStatus.FORBIDDEN, "FORBIDDEN", "Insufficient permissions to view this user");
        }

        return authHelper.requireUserById(id);
    }

    @PatchMapping("/api/auth/users/{id}")
    public User updateUserAccount(
            @RequestHeader(value = "Authorization", required = false) String authHeader,
            @PathVariable UUID id,
            @Valid @RequestBody AdminUpdateUserRequest req) {
        authHelper.requireAdmin(authHeader);
        User user = authHelper.requireUserById(id);

        if (req.role() != null) user.setRole(req.role());
        if (req.active() != null) user.setActive(req.active());
        if (req.department() != null) user.setDepartment(req.department().trim());
        if (req.jobTitle() != null) user.setJobTitle(req.jobTitle().trim());

        User saved = userRepository.save(user);
        if (Boolean.FALSE.equals(req.active())) {
            tokenService.revokeAllRefreshTokens(saved.getId());
        }
        return saved;
    }

    @DeleteMapping("/api/auth/users/{id}")
    public String deleteUserAccount(
            @RequestHeader(value = "Authorization", required = false) String authHeader,
            @PathVariable UUID id) {
        authHelper.requireAdmin(authHeader);
        User user = authHelper.requireUserById(id);

        atsCleanupService.purgeUserData(user.getId());
        tokenService.revokeAllTokens(user.getId());
        userRepository.delete(user);
        emailService.sendAccountDeletedEmail(user.getEmail(), user.getFirstName());
        return "User deleted successfully";
    }
}
