package com.ats.auth.api;

import com.ats.auth.repository.UserRepository;
import com.ats.auth.service.AuthHelper;
import lombok.RequiredArgsConstructor;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.RequestHeader;
import org.springframework.web.bind.annotation.RestController;

import java.time.LocalDateTime;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;

@RestController
@RequiredArgsConstructor
public class UserStats {

    private static final List<String> ROLES = List.of("ROLE_APPLICANT", "ROLE_HR", "ROLE_ADMIN");

    private final UserRepository userRepository;
    private final AuthHelper authHelper;

    public record RoleCount(long total, long active, long disabled) {}

    public record UserStatsResponse(
            long total,
            long active,
            long disabled,
            long emailVerified,
            long emailUnverified,
            long activeLast7d,
            long activeLast30d,
            long neverLoggedIn,
            long newLast7d,
            long newLast30d,
            Map<String, RoleCount> byRole
    ) {}

    @GetMapping("/api/auth/stats")
    public UserStatsResponse getUserStats(
            @RequestHeader(value = "Authorization", required = false) String authHeader) {
        authHelper.requireStaff(authHeader);

        LocalDateTime now = LocalDateTime.now();
        LocalDateTime sevenDaysAgo = now.minusDays(7);
        LocalDateTime thirtyDaysAgo = now.minusDays(30);

        long total = userRepository.count();
        long active = userRepository.countByActive(true);
        long disabled = Math.max(0, total - active);
        long emailVerified = userRepository.countByEmailVerified(true);
        long emailUnverified = Math.max(0, total - emailVerified);
        long activeLast7d = userRepository.countByLastLoginAtGreaterThanEqual(sevenDaysAgo);
        long activeLast30d = userRepository.countByLastLoginAtGreaterThanEqual(thirtyDaysAgo);
        long neverLoggedIn = userRepository.countByLastLoginAtIsNull();
        long newLast7d = userRepository.countByCreatedAtGreaterThanEqual(sevenDaysAgo);
        long newLast30d = userRepository.countByCreatedAtGreaterThanEqual(thirtyDaysAgo);

        Map<String, RoleCount> byRole = new LinkedHashMap<>();
        for (String role : ROLES) {
            long roleTotal = userRepository.countByRole(role);
            long roleActive = userRepository.countByRoleAndActive(role, true);
            byRole.put(role, new RoleCount(roleTotal, roleActive, Math.max(0, roleTotal - roleActive)));
        }

        return new UserStatsResponse(
                total,
                active,
                disabled,
                emailVerified,
                emailUnverified,
                activeLast7d,
                activeLast30d,
                neverLoggedIn,
                newLast7d,
                newLast30d,
                byRole
        );
    }
}
