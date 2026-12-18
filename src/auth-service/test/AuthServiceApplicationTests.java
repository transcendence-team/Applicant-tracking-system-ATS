package com.ats.auth;

import com.ats.auth.AuthServiceApplication.ApiException;
import com.ats.auth.document.AuthToken;
import com.ats.auth.document.User;
import com.ats.auth.repository.AuthTokenRepository;
import com.ats.auth.repository.UserRepository;
import com.ats.auth.service.AtsCleanupService;
import com.ats.auth.service.EmailService;
import com.ats.auth.service.TokenService;
import jakarta.servlet.http.Cookie;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.MethodOrderer;
import org.junit.jupiter.api.Order;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.TestMethodOrder;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.http.HttpHeaders;
import org.springframework.http.HttpStatus;
import org.springframework.http.MediaType;
import org.springframework.test.context.bean.override.mockito.MockitoBean;
import org.springframework.test.context.bean.override.mockito.MockitoSpyBean;
import org.springframework.test.web.servlet.MockMvc;
import org.springframework.test.web.servlet.MvcResult;
import org.springframework.test.web.servlet.setup.MockMvcBuilders;
import org.springframework.web.context.WebApplicationContext;

import java.time.Duration;
import java.util.UUID;

import static org.hamcrest.Matchers.containsString;
import static org.junit.jupiter.api.Assertions.assertFalse;
import static org.junit.jupiter.api.Assertions.assertNotEquals;
import static org.junit.jupiter.api.Assertions.assertNotNull;
import static org.junit.jupiter.api.Assertions.assertTrue;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.Mockito.doThrow;
import static org.mockito.Mockito.never;
import static org.mockito.Mockito.reset;
import static org.mockito.Mockito.verify;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.*;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.*;

@SpringBootTest
@TestMethodOrder(MethodOrderer.OrderAnnotation.class)
class AuthServiceApplicationTests {

    @Autowired
    private WebApplicationContext context;

    @Autowired
    private UserRepository userRepository;

    @Autowired
    private AuthTokenRepository authTokenRepository;

    @Autowired
    private TokenService tokenService;

    @MockitoBean
    private AtsCleanupService atsCleanupService;

    @MockitoSpyBean
    private EmailService emailService;

    @Value("${admin.email}")
    private String adminEmail;

    @Value("${admin.password}")
    private String adminPassword;

    private MockMvc mockMvc;

    private static String authToken;
    private static String adminToken;
    private static String candidateId;
    private static String hrUserId;

    @BeforeEach
    void setUp() {
        this.mockMvc = MockMvcBuilders.webAppContextSetup(this.context).build();
        reset(atsCleanupService, emailService);
    }

    private static String extractJsonField(String json, String field) {
        return json.split("\"" + field + "\":\"")[1].split("\"")[0];
    }

    private static String extractSetCookieValue(MvcResult result, String name) {
        String prefix = name + "=";
        return result.getResponse().getHeaders(HttpHeaders.SET_COOKIE).stream()
                .filter(header -> header.startsWith(prefix))
                .findFirst()
                .map(header -> header.substring(prefix.length()).split(";", 2)[0])
                .orElse("");
    }

    @Test
    @Order(1)
    void registerSuccess() throws Exception {
        User existingCandidate = userRepository.findByEmail("candidate@example.com");
        if (existingCandidate != null) {
            userRepository.delete(existingCandidate);
        }
        User existingHr = userRepository.findByEmail("hr@example.com");
        if (existingHr != null) {
            userRepository.delete(existingHr);
        }

        mockMvc.perform(post("/api/auth/register")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("""
                                {
                                  "firstName": "Jane",
                                  "lastName": "Doe",
                                  "email": "candidate@example.com",
                                  "password": "securePassword123"
                                }
                                """))
                .andExpect(status().isCreated())
                .andExpect(content().string("User registered successfully"));
    }

    @Test
    @Order(2)
    void registerDuplicateEmailReturns409() throws Exception {
        mockMvc.perform(post("/api/auth/register")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("""
                                {
                                  "firstName": "Jane",
                                  "lastName": "Doe",
                                  "email": "candidate@example.com",
                                  "password": "securePassword123"
                                }
                                """))
                .andExpect(status().isConflict())
                .andExpect(jsonPath("$.error").value("EMAIL_ALREADY_EXISTS"));
    }

    @Test
    @Order(3)
    void registerInvalidPasswordReturns400() throws Exception {
        mockMvc.perform(post("/api/auth/register")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("""
                                {
                                  "firstName": "Jane",
                                  "lastName": "Doe",
                                  "email": "shortpass@example.com",
                                  "password": "123"
                                }
                                """))
                .andExpect(status().isBadRequest())
                .andExpect(jsonPath("$.error").value("VALIDATION_FAILED"));
    }

    @Test
    @Order(4)
    void registerInvalidEmailReturns400() throws Exception {
        mockMvc.perform(post("/api/auth/register")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("""
                                {
                                  "firstName": "Jane",
                                  "lastName": "Doe",
                                  "email": "not-an-email",
                                  "password": "securePassword123"
                                }
                                """))
                .andExpect(status().isBadRequest())
                .andExpect(jsonPath("$.error").value("VALIDATION_FAILED"));
    }

    @Test
    @Order(5)
    void loginUnverifiedEmailSucceedsAndCanRequestVerification() throws Exception {
        MvcResult loginResult = mockMvc.perform(post("/api/auth/login")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("""
                                {
                                  "email": "candidate@example.com",
                                  "password": "securePassword123"
                                }
                                """))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.accessToken").isNotEmpty())
                .andExpect(jsonPath("$.tokenType").value("Bearer"))
                .andReturn();

        String unverifiedJwt = extractJsonField(loginResult.getResponse().getContentAsString(), "accessToken");

        mockMvc.perform(get("/api/auth/me")
                        .header("Authorization", "Bearer " + unverifiedJwt))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.emailVerified").value(false));

        mockMvc.perform(post("/api/auth/send-verification")
                        .header("Authorization", "Bearer " + unverifiedJwt))
                .andExpect(status().isOk())
                .andExpect(content().string("Verification email sent"));
    }

    @Test
    @Order(6)
    void verifyEmailInvalidTokenReturns400() throws Exception {
        mockMvc.perform(post("/api/auth/verify-email")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("""
                                {
                                  "token": "invalid-or-expired-token"
                                }
                                """))
                .andExpect(status().isBadRequest())
                .andExpect(jsonPath("$.error").value("INVALID_OR_EXPIRED_TOKEN"));
    }

    @Test
    @Order(7)
    void resendVerificationAndVerifyEmailSuccess() throws Exception {
        mockMvc.perform(post("/api/auth/resend-verification")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("""
                                {
                                  "email": "candidate@example.com"
                                }
                                """))
                .andExpect(status().isOk());

        User candidate = userRepository.findByEmail("candidate@example.com");
        String rawToken = tokenService.createToken(
                candidate.getId(),
                AuthToken.TokenType.EMAIL_VERIFICATION,
                Duration.ofHours(24)
        );

        mockMvc.perform(post("/api/auth/verify-email")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("""
                                {
                                  "token": "%s"
                                }
                                """.formatted(rawToken)))
                .andExpect(status().isOk())
                .andExpect(content().string("Email verified successfully"));

        // Reusing the same token must fail
        mockMvc.perform(post("/api/auth/verify-email")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("""
                                {
                                  "token": "%s"
                                }
                                """.formatted(rawToken)))
                .andExpect(status().isBadRequest())
                .andExpect(jsonPath("$.error").value("INVALID_OR_EXPIRED_TOKEN"));
    }

    @Test
    @Order(8)
    void loginSuccessAndSendVerificationWhenAlreadyVerifiedReturns409() throws Exception {
        MvcResult result = mockMvc.perform(post("/api/auth/login")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("""
                                {
                                  "email": "candidate@example.com",
                                  "password": "securePassword123"
                                }
                                """))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.accessToken").isNotEmpty())
                .andExpect(jsonPath("$.tokenType").value("Bearer"))
                .andReturn();

        authToken = extractJsonField(result.getResponse().getContentAsString(), "accessToken");

        mockMvc.perform(post("/api/auth/send-verification")
                        .header("Authorization", "Bearer " + authToken))
                .andExpect(status().isConflict())
                .andExpect(jsonPath("$.error").value("EMAIL_ALREADY_VERIFIED"));
    }

    @Test
    @Order(9)
    void loginInvalidCredentialsReturns401() throws Exception {
        mockMvc.perform(post("/api/auth/login")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("""
                                {
                                  "email": "candidate@example.com",
                                  "password": "wrongPassword123"
                                }
                                """))
                .andExpect(status().isUnauthorized())
                .andExpect(jsonPath("$.error").value("INVALID_CREDENTIALS"));
    }

    @Test
    @Order(10)
    void loginMissingFieldReturns400() throws Exception {
        mockMvc.perform(post("/api/auth/login")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("""
                                {
                                  "email": "candidate@example.com"
                                }
                                """))
                .andExpect(status().isBadRequest())
                .andExpect(jsonPath("$.error").value("VALIDATION_FAILED"));
    }

    @Test
    @Order(11)
    void getCurrentUserSuccess() throws Exception {
        MvcResult result = mockMvc.perform(get("/api/auth/me")
                        .header("Authorization", "Bearer " + authToken))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.id").isNotEmpty())
                .andExpect(jsonPath("$.email").value("candidate@example.com"))
                .andExpect(jsonPath("$.firstName").value("Jane"))
                .andExpect(jsonPath("$.lastName").value("Doe"))
                .andExpect(jsonPath("$.role").value("ROLE_APPLICANT"))
                .andExpect(jsonPath("$.passwordHash").doesNotExist())
                .andReturn();

        candidateId = extractJsonField(result.getResponse().getContentAsString(), "id");
    }

    @Test
    @Order(12)
    void updateCurrentUserProfileInfo() throws Exception {
        mockMvc.perform(patch("/api/auth/me")
                        .header("Authorization", "Bearer " + authToken)
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("""
                                {
                                  "phone": "+1-555-0199",
                                  "location": "Paris, France",
                                  "linkedinUrl": "https://linkedin.com/in/janedoe",
                                  "githubUrl": "https://github.com/janedoe",
                                  "portfolioUrl": "https://janedoe.dev",
                                  "bio": "Full-stack engineer with 4 years of experience."
                                }
                                """))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.phone").value("+1-555-0199"))
                .andExpect(jsonPath("$.location").value("Paris, France"))
                .andExpect(jsonPath("$.linkedinUrl").value("https://linkedin.com/in/janedoe"))
                .andExpect(jsonPath("$.githubUrl").value("https://github.com/janedoe"))
                .andExpect(jsonPath("$.portfolioUrl").value("https://janedoe.dev"))
                .andExpect(jsonPath("$.bio").value("Full-stack engineer with 4 years of experience."));
    }

    @Test
    @Order(13)
    void updateEmailAddressWithCurrentPassword() throws Exception {
        authTokenRepository.deleteAll();

        mockMvc.perform(patch("/api/auth/me")
                        .header("Authorization", "Bearer " + authToken)
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("""
                                {
                                  "password": "securePassword123",
                                  "email": "candidate.updated@example.com"
                                }
                                """))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.email").value("candidate.updated@example.com"))
                .andExpect(jsonPath("$.emailVerified").value(false));

        User updatedCandidate = userRepository.findByEmail("candidate.updated@example.com");
        assertTrue(authTokenRepository.findAll().stream().anyMatch(
                token -> token.getUserId().equals(updatedCandidate.getId())
                        && token.getType() == AuthToken.TokenType.EMAIL_VERIFICATION
                        && !token.isUsed()
        ));

        // Restore original email for subsequent ordered tests
        mockMvc.perform(patch("/api/auth/me")
                        .header("Authorization", "Bearer " + authToken)
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("""
                                {
                                  "password": "securePassword123",
                                  "email": "candidate@example.com"
                                }
                                """))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.email").value("candidate@example.com"));
    }

    @Test
    @Order(14)
    void getCurrentUserWithoutTokenReturns401() throws Exception {
        mockMvc.perform(get("/api/auth/me"))
                .andExpect(status().isUnauthorized())
                .andExpect(jsonPath("$.error").value("UNAUTHORIZED"));
    }

    @Test
    @Order(15)
    void getCurrentUserWithInvalidTokenReturns401() throws Exception {
        mockMvc.perform(get("/api/auth/me")
                        .header("Authorization", "Bearer invalid.token.payload"))
                .andExpect(status().isUnauthorized())
                .andExpect(jsonPath("$.error").value("UNAUTHORIZED"));
    }

    @Test
    @Order(16)
    void changePasswordWrongCurrentPasswordReturns401() throws Exception {
        mockMvc.perform(post("/api/auth/change-password")
                        .header("Authorization", "Bearer " + authToken)
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("""
                                {
                                  "currentPassword": "wrongCurrentPassword",
                                  "newPassword": "newSecurePassword456"
                                }
                                """))
                .andExpect(status().isUnauthorized())
                .andExpect(jsonPath("$.error").value("INVALID_CREDENTIALS"));
    }

    @Test
    @Order(17)
    void changePasswordSuccessAndRestore() throws Exception {
        mockMvc.perform(post("/api/auth/change-password")
                        .header("Authorization", "Bearer " + authToken)
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("""
                                {
                                  "currentPassword": "securePassword123",
                                  "newPassword": "newSecurePassword456"
                                }
                                """))
                .andExpect(status().isOk())
                .andExpect(content().string("Password changed successfully"));

        // Verify login works with the new password and restore original password
        mockMvc.perform(post("/api/auth/change-password")
                        .header("Authorization", "Bearer " + authToken)
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("""
                                {
                                  "currentPassword": "newSecurePassword456",
                                  "newPassword": "securePassword123"
                                }
                                """))
                .andExpect(status().isOk());
    }

    @Test
    @Order(18)
    void forgotAndResetPasswordFlow() throws Exception {
        // Always returns 200 even for unknown email (no enumeration)
        mockMvc.perform(post("/api/auth/forgot-password")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("""
                                {
                                  "email": "doesnotexist@example.com"
                                }
                                """))
                .andExpect(status().isOk());

        mockMvc.perform(post("/api/auth/forgot-password")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("""
                                {
                                  "email": "candidate@example.com"
                                }
                                """))
                .andExpect(status().isOk());

        // Invalid token returns 400
        mockMvc.perform(post("/api/auth/reset-password")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("""
                                {
                                  "token": "bad-reset-token",
                                  "newPassword": "resetPassword789"
                                }
                                """))
                .andExpect(status().isBadRequest())
                .andExpect(jsonPath("$.error").value("INVALID_OR_EXPIRED_TOKEN"));

        // Valid reset token updates password
        User candidate = userRepository.findByEmail("candidate@example.com");
        String resetToken = tokenService.createToken(
                candidate.getId(),
                AuthToken.TokenType.PASSWORD_RESET,
                Duration.ofMinutes(30)
        );

        mockMvc.perform(post("/api/auth/reset-password")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("""
                                {
                                  "token": "%s",
                                  "newPassword": "resetPassword789"
                                }
                                """.formatted(resetToken)))
                .andExpect(status().isOk())
                .andExpect(content().string("Password reset successfully"));

        // Reusing reset token must fail
        mockMvc.perform(post("/api/auth/reset-password")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("""
                                {
                                  "token": "%s",
                                  "newPassword": "anotherPassword123"
                                }
                                """.formatted(resetToken)))
                .andExpect(status().isBadRequest())
                .andExpect(jsonPath("$.error").value("INVALID_OR_EXPIRED_TOKEN"));

        // Login with new password works, then restore original password for remaining tests
        mockMvc.perform(post("/api/auth/login")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("""
                                {
                                  "email": "candidate@example.com",
                                  "password": "resetPassword789"
                                }
                                """))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.accessToken").isNotEmpty());

        mockMvc.perform(post("/api/auth/change-password")
                        .header("Authorization", "Bearer " + authToken)
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("""
                                {
                                  "currentPassword": "resetPassword789",
                                  "newPassword": "securePassword123"
                                }
                                """))
                .andExpect(status().isOk());
    }

    @Test
    @Order(19)
    void adminLoginSuccess() throws Exception {
        MvcResult result = mockMvc.perform(post("/api/auth/login")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("""
                                {
                                  "email": "%s",
                                  "password": "%s"
                                }
                                """.formatted(adminEmail, adminPassword)))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.accessToken").isNotEmpty())
                .andReturn();

        adminToken = extractJsonField(result.getResponse().getContentAsString(), "accessToken");
    }

    @Test
    @Order(20)
    void createUserForbiddenForNonAdminReturns403() throws Exception {
        mockMvc.perform(post("/api/auth/create-user")
                        .header("Authorization", "Bearer " + authToken)
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("""
                                {
                                  "firstName": "Bob",
                                  "lastName": "Recruiter",
                                  "email": "hr@example.com",
                                  "password": "hrPassword123",
                                  "role": "ROLE_HR"
                                }
                                """))
                .andExpect(status().isForbidden())
                .andExpect(jsonPath("$.error").value("FORBIDDEN"));
    }

    @Test
    @Order(21)
    void createUserByAdminSuccess() throws Exception {
        mockMvc.perform(post("/api/auth/create-user")
                        .header("Authorization", "Bearer " + adminToken)
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("""
                                {
                                  "firstName": "Bob",
                                  "lastName": "Recruiter",
                                  "email": "hr@example.com",
                                  "password": "hrPassword123",
                                  "role": "ROLE_HR"
                                }
                                """))
                .andExpect(status().isCreated())
                .andExpect(content().string("User created successfully with role: ROLE_HR"));

        User hrUser = userRepository.findByEmail("hr@example.com");
        hrUserId = hrUser.getId().toString();
    }

    @Test
    @Order(22)
    void listUsersForbiddenForNonAdminReturns403() throws Exception {
        mockMvc.perform(get("/api/auth/users")
                        .header("Authorization", "Bearer " + authToken))
                .andExpect(status().isForbidden())
                .andExpect(jsonPath("$.error").value("FORBIDDEN"));
    }

    @Test
    @Order(23)
    void listUsersByAdminSuccess() throws Exception {
        mockMvc.perform(get("/api/auth/users")
                        .header("Authorization", "Bearer " + adminToken))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$").isArray())
                .andExpect(jsonPath("$[0].id").isNotEmpty());
    }

    @Test
    @Order(24)
    void getUserByIdSuccessForAdminAndSelf() throws Exception {
        // Admin can view any user by ID
        mockMvc.perform(get("/api/auth/users/" + hrUserId)
                        .header("Authorization", "Bearer " + adminToken))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.email").value("hr@example.com"))
                .andExpect(jsonPath("$.role").value("ROLE_HR"));

        // Applicant can view their own profile by ID
        mockMvc.perform(get("/api/auth/users/" + candidateId)
                        .header("Authorization", "Bearer " + authToken))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.email").value("candidate@example.com"));
    }

    @Test
    @Order(25)
    void getUserByIdForbiddenForOtherApplicantReturns403() throws Exception {
        mockMvc.perform(get("/api/auth/users/" + hrUserId)
                        .header("Authorization", "Bearer " + authToken))
                .andExpect(status().isForbidden())
                .andExpect(jsonPath("$.error").value("FORBIDDEN"));
    }

    @Test
    @Order(26)
    void getUserByIdNotFoundReturns404() throws Exception {
        mockMvc.perform(get("/api/auth/users/00000000-0000-0000-0000-000000000000")
                        .header("Authorization", "Bearer " + adminToken))
                .andExpect(status().isNotFound())
                .andExpect(jsonPath("$.error").value("USER_NOT_FOUND"));
    }

    @Test
    @Order(27)
    void updateUserAccountByAdminAndDisableCheck() throws Exception {
        mockMvc.perform(patch("/api/auth/users/" + hrUserId)
                        .header("Authorization", "Bearer " + adminToken)
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("""
                                {
                                  "role": "ROLE_HR",
                                  "active": false,
                                  "department": "Talent Acquisition",
                                  "jobTitle": "Senior Recruiter"
                                }
                                """))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.active").value(false))
                .andExpect(jsonPath("$.department").value("Talent Acquisition"))
                .andExpect(jsonPath("$.jobTitle").value("Senior Recruiter"));

        // Verify disabled account cannot log in (403 ACCOUNT_DISABLED)
        mockMvc.perform(post("/api/auth/login")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("""
                                {
                                  "email": "hr@example.com",
                                  "password": "hrPassword123"
                                }
                                """))
                .andExpect(status().isForbidden())
                .andExpect(jsonPath("$.error").value("ACCOUNT_DISABLED"));
    }

    @Test
    @Order(28)
    void deleteUserAccountByAdminSuccess() throws Exception {
        mockMvc.perform(delete("/api/auth/users/" + hrUserId)
                        .header("Authorization", "Bearer " + adminToken))
                .andExpect(status().isOk())
                .andExpect(content().string("User deleted successfully"));

        verify(atsCleanupService).purgeUserData(UUID.fromString(hrUserId));
        verify(emailService).sendAccountDeletedEmail("hr@example.com", "Bob");
    }

    @Test
    @Order(29)
    void deleteCurrentUserAccount() throws Exception {
        mockMvc.perform(delete("/api/auth/me")
                        .header("Authorization", "Bearer " + authToken)
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("""
                                {
                                  "password": "securePassword123"
                                }
                                """))
                .andExpect(status().isOk())
                .andExpect(content().string("User deleted successfully"));

        verify(atsCleanupService).purgeUserData(UUID.fromString(candidateId));
        verify(emailService).sendAccountDeletedEmail("candidate@example.com", "Jane");
        authTokenRepository.deleteAll();
    }

    @Test
    @Order(30)
    void refreshTokenRotationReplayAndLogout() throws Exception {
        User existing = userRepository.findByEmail("refresh@example.com");
        if (existing != null) {
            userRepository.delete(existing);
        }

        // Missing cookie returns 401
        mockMvc.perform(post("/api/auth/refresh"))
                .andExpect(status().isUnauthorized())
                .andExpect(jsonPath("$.error").value("UNAUTHORIZED"));

        mockMvc.perform(post("/api/auth/register")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("""
                                {
                                  "firstName": "Ref",
                                  "lastName": "Resh",
                                  "email": "refresh@example.com",
                                  "password": "refreshPassword123"
                                }
                                """))
                .andExpect(status().isCreated());

        MvcResult loginResult = mockMvc.perform(post("/api/auth/login")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("""
                                {
                                  "email": "refresh@example.com",
                                  "password": "refreshPassword123"
                                }
                                """))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.accessToken").isNotEmpty())
                .andExpect(header().string(HttpHeaders.SET_COOKIE, containsString("refreshToken=")))
                .andExpect(header().string(HttpHeaders.SET_COOKIE, containsString("HttpOnly")))
                .andExpect(header().string(HttpHeaders.SET_COOKIE, containsString("Secure")))
                .andReturn();

        String firstRefreshToken = extractSetCookieValue(loginResult, TokenService.REFRESH_COOKIE_NAME);
        assertFalse(firstRefreshToken.isBlank());

        // Valid refresh rotates the refresh token and returns a new access token
        MvcResult refreshResult = mockMvc.perform(post("/api/auth/refresh")
                        .cookie(new Cookie(TokenService.REFRESH_COOKIE_NAME, firstRefreshToken)))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.accessToken").isNotEmpty())
                .andExpect(jsonPath("$.tokenType").value("Bearer"))
                .andReturn();

        String secondRefreshToken = extractSetCookieValue(refreshResult, TokenService.REFRESH_COOKIE_NAME);
        assertFalse(secondRefreshToken.isBlank());
        assertNotEquals(firstRefreshToken, secondRefreshToken);

        // Replaying the consumed first refresh token must fail with 401 and clear cookie
        mockMvc.perform(post("/api/auth/refresh")
                        .cookie(new Cookie(TokenService.REFRESH_COOKIE_NAME, firstRefreshToken)))
                .andExpect(status().isUnauthorized())
                .andExpect(jsonPath("$.error").value("INVALID_OR_EXPIRED_TOKEN"))
                .andExpect(header().string(HttpHeaders.SET_COOKIE, containsString("Max-Age=0")));

        // Logout revokes the active refresh token and clears cookie
        mockMvc.perform(post("/api/auth/logout")
                        .cookie(new Cookie(TokenService.REFRESH_COOKIE_NAME, secondRefreshToken)))
                .andExpect(status().isOk())
                .andExpect(content().string("Logged out successfully"))
                .andExpect(header().string(HttpHeaders.SET_COOKIE, containsString("Max-Age=0")));

        mockMvc.perform(post("/api/auth/refresh")
                        .cookie(new Cookie(TokenService.REFRESH_COOKIE_NAME, secondRefreshToken)))
                .andExpect(status().isUnauthorized())
                .andExpect(jsonPath("$.error").value("INVALID_OR_EXPIRED_TOKEN"));
    }

    @Test
    @Order(31)
    void refreshPicksUpUpdatedRoleAfterAdminPromotion() throws Exception {
        MvcResult loginResult = mockMvc.perform(post("/api/auth/login")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("""
                                {
                                  "email": "refresh@example.com",
                                  "password": "refreshPassword123"
                                }
                                """))
                .andExpect(status().isOk())
                .andReturn();

        String oldAccessToken = extractJsonField(loginResult.getResponse().getContentAsString(), "accessToken");
        String refreshToken = extractSetCookieValue(loginResult, TokenService.REFRESH_COOKIE_NAME);

        // Old token has ROLE_APPLICANT -> 403 on admin endpoint
        mockMvc.perform(get("/api/auth/users")
                        .header("Authorization", "Bearer " + oldAccessToken))
                .andExpect(status().isForbidden());

        // Admin promotes user to ROLE_ADMIN
        User refreshUser = userRepository.findByEmail("refresh@example.com");
        mockMvc.perform(patch("/api/auth/users/" + refreshUser.getId())
                        .header("Authorization", "Bearer " + adminToken)
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("""
                                {
                                  "role": "ROLE_ADMIN"
                                }
                                """))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.role").value("ROLE_ADMIN"));

        // Refreshing yields a new JWT carrying ROLE_ADMIN
        MvcResult refreshResult = mockMvc.perform(post("/api/auth/refresh")
                        .cookie(new Cookie(TokenService.REFRESH_COOKIE_NAME, refreshToken)))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.accessToken").isNotEmpty())
                .andReturn();

        String newAccessToken = extractJsonField(refreshResult.getResponse().getContentAsString(), "accessToken");

        mockMvc.perform(get("/api/auth/users")
                        .header("Authorization", "Bearer " + newAccessToken))
                .andExpect(status().isOk());
    }

    @Test
    @Order(32)
    void passwordChangeAndResetRevokeRefreshTokens() throws Exception {
        MvcResult login1 = mockMvc.perform(post("/api/auth/login")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("""
                                {
                                  "email": "refresh@example.com",
                                  "password": "refreshPassword123"
                                }
                                """))
                .andExpect(status().isOk())
                .andReturn();

        String access1 = extractJsonField(login1.getResponse().getContentAsString(), "accessToken");
        String refresh1 = extractSetCookieValue(login1, TokenService.REFRESH_COOKIE_NAME);

        MvcResult changePasswordResult = mockMvc.perform(post("/api/auth/change-password")
                        .header("Authorization", "Bearer " + access1)
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("""
                                {
                                  "currentPassword": "refreshPassword123",
                                  "newPassword": "changedPassword456"
                                }
                                """))
                .andExpect(status().isOk())
                .andExpect(header().string(HttpHeaders.SET_COOKIE, containsString("refreshToken=")))
                .andReturn();

        String reissuedRefresh = extractSetCookieValue(changePasswordResult, TokenService.REFRESH_COOKIE_NAME);
        assertFalse(reissuedRefresh.isBlank());
        assertNotEquals(refresh1, reissuedRefresh);

        // Refresh token issued before password change must be revoked
        mockMvc.perform(post("/api/auth/refresh")
                        .cookie(new Cookie(TokenService.REFRESH_COOKIE_NAME, refresh1)))
                .andExpect(status().isUnauthorized())
                .andExpect(jsonPath("$.error").value("INVALID_OR_EXPIRED_TOKEN"));

        // Reissued refresh token from change-password must work for the current session
        mockMvc.perform(post("/api/auth/refresh")
                        .cookie(new Cookie(TokenService.REFRESH_COOKIE_NAME, reissuedRefresh)))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.accessToken").isNotEmpty());

        // Login with changed password, then reset password
        MvcResult login2 = mockMvc.perform(post("/api/auth/login")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("""
                                {
                                  "email": "refresh@example.com",
                                  "password": "changedPassword456"
                                }
                                """))
                .andExpect(status().isOk())
                .andReturn();

        String refresh2 = extractSetCookieValue(login2, TokenService.REFRESH_COOKIE_NAME);
        User refreshUser = userRepository.findByEmail("refresh@example.com");
        String resetToken = tokenService.createToken(
                refreshUser.getId(),
                AuthToken.TokenType.PASSWORD_RESET,
                Duration.ofMinutes(30)
        );

        mockMvc.perform(post("/api/auth/reset-password")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("""
                                {
                                  "token": "%s",
                                  "newPassword": "resetPassword789"
                                }
                                """.formatted(resetToken)))
                .andExpect(status().isOk());

        // Refresh token issued before password reset must be revoked
        mockMvc.perform(post("/api/auth/refresh")
                        .cookie(new Cookie(TokenService.REFRESH_COOKIE_NAME, refresh2)))
                .andExpect(status().isUnauthorized())
                .andExpect(jsonPath("$.error").value("INVALID_OR_EXPIRED_TOKEN"));
    }

    @Test
    @Order(33)
    void adminDisableRevokesRefreshTokensAndCleanup() throws Exception {
        MvcResult loginResult = mockMvc.perform(post("/api/auth/login")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("""
                                {
                                  "email": "refresh@example.com",
                                  "password": "resetPassword789"
                                }
                                """))
                .andExpect(status().isOk())
                .andReturn();

        String refreshToken = extractSetCookieValue(loginResult, TokenService.REFRESH_COOKIE_NAME);
        User refreshUser = userRepository.findByEmail("refresh@example.com");

        mockMvc.perform(patch("/api/auth/users/" + refreshUser.getId())
                        .header("Authorization", "Bearer " + adminToken)
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("""
                                {
                                  "active": false
                                }
                                """))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.active").value(false));

        // Disabled user's refresh token was revoked -> 401
        mockMvc.perform(post("/api/auth/refresh")
                        .cookie(new Cookie(TokenService.REFRESH_COOKIE_NAME, refreshToken)))
                .andExpect(status().isUnauthorized())
                .andExpect(jsonPath("$.error").value("INVALID_OR_EXPIRED_TOKEN"));

        // Cleanup
        mockMvc.perform(delete("/api/auth/users/" + refreshUser.getId())
                        .header("Authorization", "Bearer " + adminToken))
                .andExpect(status().isOk());

        authTokenRepository.deleteAll();
    }

    @Test
    @Order(34)
    void userStatsEndpointEnforcesStaffRbacAndReturnsAggregateCounts() throws Exception {
        // Missing token -> 401
        mockMvc.perform(get("/api/auth/stats"))
                .andExpect(status().isUnauthorized())
                .andExpect(jsonPath("$.error").value("UNAUTHORIZED"));

        // Create an HR user and an unverified/disabled applicant for aggregate verification
        mockMvc.perform(post("/api/auth/create-user")
                        .header("Authorization", "Bearer " + adminToken)
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("""
                                {
                                  "firstName": "Stats",
                                  "lastName": "Recruiter",
                                  "email": "stats-hr@example.com",
                                  "password": "statsPassword123",
                                  "role": "ROLE_HR"
                                }
                                """))
                .andExpect(status().isCreated());

        mockMvc.perform(post("/api/auth/register")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("""
                                {
                                  "firstName": "Stats",
                                  "lastName": "Applicant",
                                  "email": "stats-applicant@example.com",
                                  "password": "statsPassword123"
                                }
                                """))
                .andExpect(status().isCreated());

        User statsHr = userRepository.findByEmail("stats-hr@example.com");
        User statsApplicant = userRepository.findByEmail("stats-applicant@example.com");

        try {
            // Log in as Applicant (active, unverified) and verify 403 FORBIDDEN on /api/auth/stats
            MvcResult applicantLogin = mockMvc.perform(post("/api/auth/login")
                            .contentType(MediaType.APPLICATION_JSON)
                            .content("""
                                    {
                                      "email": "stats-applicant@example.com",
                                      "password": "statsPassword123"
                                    }
                                    """))
                    .andExpect(status().isOk())
                    .andReturn();
            String applicantAccessToken = extractJsonField(applicantLogin.getResponse().getContentAsString(), "accessToken");

            mockMvc.perform(get("/api/auth/stats")
                            .header("Authorization", "Bearer " + applicantAccessToken))
                    .andExpect(status().isForbidden())
                    .andExpect(jsonPath("$.error").value("FORBIDDEN"));

            // Log in as HR (verified, active, logged in now) and disable the applicant
            MvcResult hrLogin = mockMvc.perform(post("/api/auth/login")
                            .contentType(MediaType.APPLICATION_JSON)
                            .content("""
                                    {
                                      "email": "stats-hr@example.com",
                                      "password": "statsPassword123"
                                    }
                                    """))
                    .andExpect(status().isOk())
                    .andReturn();
            String hrAccessToken = extractJsonField(hrLogin.getResponse().getContentAsString(), "accessToken");

            mockMvc.perform(patch("/api/auth/users/" + statsApplicant.getId())
                            .header("Authorization", "Bearer " + adminToken)
                            .contentType(MediaType.APPLICATION_JSON)
                            .content("""
                                    {
                                      "active": false
                                    }
                                    """))
                    .andExpect(status().isOk());

            long expectedTotal = userRepository.count();
            long expectedActive = userRepository.countByActive(true);
            long expectedVerified = userRepository.countByEmailVerified(true);

            // Both HR and Admin can access /api/auth/stats with accurate counts and no PII
            for (String staffToken : new String[]{hrAccessToken, adminToken}) {
                mockMvc.perform(get("/api/auth/stats")
                                .header("Authorization", "Bearer " + staffToken))
                        .andExpect(status().isOk())
                        .andExpect(jsonPath("$.total").value(expectedTotal))
                        .andExpect(jsonPath("$.active").value(expectedActive))
                        .andExpect(jsonPath("$.disabled").value(expectedTotal - expectedActive))
                        .andExpect(jsonPath("$.emailVerified").value(expectedVerified))
                        .andExpect(jsonPath("$.emailUnverified").value(expectedTotal - expectedVerified))
                        .andExpect(jsonPath("$.activeLast7d").isNumber())
                        .andExpect(jsonPath("$.activeLast30d").isNumber())
                        .andExpect(jsonPath("$.neverLoggedIn").isNumber())
                        .andExpect(jsonPath("$.newLast7d").isNumber())
                        .andExpect(jsonPath("$.newLast30d").isNumber())
                        .andExpect(jsonPath("$.byRole.ROLE_ADMIN.total").isNumber())
                        .andExpect(jsonPath("$.byRole.ROLE_HR.active").value(1))
                        .andExpect(jsonPath("$.byRole.ROLE_APPLICANT.disabled").value(1))
                        .andExpect(jsonPath("$.email").doesNotExist());
            }
        } finally {
            if (statsHr != null) userRepository.deleteById(statsHr.getId());
            if (statsApplicant != null) userRepository.deleteById(statsApplicant.getId());
            authTokenRepository.deleteAll();
        }
    }

    @Test
    @Order(35)
    void updateProfileValidatesExternalUrls() throws Exception {
        // Valid LinkedIn (including subdomain), GitHub (www), and Portfolio URLs succeed
        mockMvc.perform(patch("/api/auth/me")
                        .header("Authorization", "Bearer " + adminToken)
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("""
                                {
                                  "linkedinUrl": "  https://fr.linkedin.com/in/admin-user  ",
                                  "githubUrl": "https://www.github.com/admin-user",
                                  "portfolioUrl": "https://admin.example.dev/work"
                                }
                                """))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.linkedinUrl").value("https://fr.linkedin.com/in/admin-user"))
                .andExpect(jsonPath("$.githubUrl").value("https://www.github.com/admin-user"))
                .andExpect(jsonPath("$.portfolioUrl").value("https://admin.example.dev/work"));

        // Blank strings clear existing URLs
        mockMvc.perform(patch("/api/auth/me")
                        .header("Authorization", "Bearer " + adminToken)
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("""
                                {
                                  "linkedinUrl": "",
                                  "githubUrl": "   ",
                                  "portfolioUrl": ""
                                }
                                """))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.linkedinUrl").value(""))
                .andExpect(jsonPath("$.githubUrl").value(""))
                .andExpect(jsonPath("$.portfolioUrl").value(""));

        // Malicious schemes, malformed URLs, and wrong/lookalike domains return 400 VALIDATION_FAILED
        String[] invalidPayloads = {
                """
                {"portfolioUrl": "javascript:alert(1)"}
                """,
                """
                {"portfolioUrl": "data:text/html,<script>alert(1)</script>"}
                """,
                """
                {"portfolioUrl": "file:///etc/passwd"}
                """,
                """
                {"portfolioUrl": "not a valid url"}
                """,
                """
                {"portfolioUrl": "https:///missing-host"}
                """,
                """
                {"linkedinUrl": "https://notlinkedin.com/in/alice"}
                """,
                """
                {"linkedinUrl": "https://linkedin.com.evil.com/in/alice"}
                """,
                """
                {"githubUrl": "https://example.com/alice"}
                """,
                """
                {"githubUrl": "https://sub.github.com/alice"}
                """,
                """
                {"githubUrl": "https://github.com.evil.com/alice"}
                """
        };

        for (String payload : invalidPayloads) {
            mockMvc.perform(patch("/api/auth/me")
                            .header("Authorization", "Bearer " + adminToken)
                            .contentType(MediaType.APPLICATION_JSON)
                            .content(payload))
                    .andExpect(status().isBadRequest())
                    .andExpect(jsonPath("$.error").value("VALIDATION_FAILED"));
        }
    }

    @Test
    @Order(36)
    void deleteAbortsWhenAtsCleanupFails() throws Exception {
        User existing = userRepository.findByEmail("cleanup-fail@example.com");
        if (existing != null) {
            userRepository.delete(existing);
        }

        mockMvc.perform(post("/api/auth/register")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("""
                                {
                                  "firstName": "Fail",
                                  "lastName": "Safe",
                                  "email": "cleanup-fail@example.com",
                                  "password": "failSafePassword123"
                                }
                                """))
                .andExpect(status().isCreated());

        User tempUser = userRepository.findByEmail("cleanup-fail@example.com");
        assertNotNull(tempUser);

        try {
            MvcResult loginResult = mockMvc.perform(post("/api/auth/login")
                            .contentType(MediaType.APPLICATION_JSON)
                            .content("""
                                    {
                                      "email": "cleanup-fail@example.com",
                                      "password": "failSafePassword123"
                                    }
                                    """))
                    .andExpect(status().isOk())
                    .andReturn();
            String tempToken = extractJsonField(loginResult.getResponse().getContentAsString(), "accessToken");

            doThrow(new ApiException(
                    HttpStatus.BAD_GATEWAY,
                    "ATS_CLEANUP_FAILED",
                    "Failed to clean up user data in ATS service; account was not deleted"
            )).when(atsCleanupService).purgeUserData(tempUser.getId());

            // Self-delete fails closed and leaves user intact
            mockMvc.perform(delete("/api/auth/me")
                            .header("Authorization", "Bearer " + tempToken)
                            .contentType(MediaType.APPLICATION_JSON)
                            .content("""
                                    {
                                      "password": "failSafePassword123"
                                    }
                                    """))
                    .andExpect(status().isBadGateway())
                    .andExpect(jsonPath("$.error").value("ATS_CLEANUP_FAILED"));
            assertTrue(userRepository.findById(tempUser.getId()).isPresent());

            // Admin-delete also fails closed and leaves user intact
            mockMvc.perform(delete("/api/auth/users/" + tempUser.getId())
                            .header("Authorization", "Bearer " + adminToken))
                    .andExpect(status().isBadGateway())
                    .andExpect(jsonPath("$.error").value("ATS_CLEANUP_FAILED"));
            assertTrue(userRepository.findById(tempUser.getId()).isPresent());
            verify(emailService, never()).sendAccountDeletedEmail(any(), any());
        } finally {
            userRepository.deleteById(tempUser.getId());
            authTokenRepository.deleteByUserId(tempUser.getId());
        }
    }

    @Test
    @Order(37)
    void exportAccountDataRequiresAuthExcludesSecretsAndSendsConfirmationEmail() throws Exception {
        // Missing token -> 401
        mockMvc.perform(get("/api/auth/me/export"))
                .andExpect(status().isUnauthorized())
                .andExpect(jsonPath("$.error").value("UNAUTHORIZED"));

        // Invalid token -> 401
        mockMvc.perform(get("/api/auth/me/export")
                        .header("Authorization", "Bearer invalid.token.value"))
                .andExpect(status().isUnauthorized())
                .andExpect(jsonPath("$.error").value("UNAUTHORIZED"));

        User existing = userRepository.findByEmail("gdpr-export@example.com");
        if (existing != null) {
            userRepository.delete(existing);
        }

        mockMvc.perform(post("/api/auth/register")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("""
                                {
                                  "firstName": "Ada",
                                  "lastName": "Lovelace",
                                  "email": "gdpr-export@example.com",
                                  "password": "exportPassword123"
                                }
                                """))
                .andExpect(status().isCreated());

        User exportUser = userRepository.findByEmail("gdpr-export@example.com");
        assertNotNull(exportUser);

        try {
            MvcResult loginResult = mockMvc.perform(post("/api/auth/login")
                            .contentType(MediaType.APPLICATION_JSON)
                            .content("""
                                    {
                                      "email": "gdpr-export@example.com",
                                      "password": "exportPassword123"
                                    }
                                    """))
                    .andExpect(status().isOk())
                    .andReturn();
            String exportToken = extractJsonField(loginResult.getResponse().getContentAsString(), "accessToken");

            mockMvc.perform(patch("/api/auth/me")
                            .header("Authorization", "Bearer " + exportToken)
                            .contentType(MediaType.APPLICATION_JSON)
                            .content("""
                                    {
                                      "phone": "+44-20-7946-0958",
                                      "location": "London, UK",
                                      "bio": "Analytical Engine pioneer."
                                    }
                                    """))
                    .andExpect(status().isOk());

            MvcResult exportResult = mockMvc.perform(get("/api/auth/me/export")
                            .header("Authorization", "Bearer " + exportToken))
                    .andExpect(status().isOk())
                    .andExpect(header().string(HttpHeaders.CACHE_CONTROL, containsString("no-store")))
                    .andExpect(jsonPath("$.exportedAt").isNotEmpty())
                    .andExpect(jsonPath("$.id").value(exportUser.getId().toString()))
                    .andExpect(jsonPath("$.email").value("gdpr-export@example.com"))
                    .andExpect(jsonPath("$.role").value("ROLE_APPLICANT"))
                    .andExpect(jsonPath("$.firstName").value("Ada"))
                    .andExpect(jsonPath("$.lastName").value("Lovelace"))
                    .andExpect(jsonPath("$.phone").value("+44-20-7946-0958"))
                    .andExpect(jsonPath("$.location").value("London, UK"))
                    .andExpect(jsonPath("$.bio").value("Analytical Engine pioneer."))
                    .andExpect(jsonPath("$.active").value(true))
                    .andExpect(jsonPath("$.passwordHash").doesNotExist())
                    .andExpect(jsonPath("$.auth_tokens").doesNotExist())
                    .andExpect(jsonPath("$.authTokens").doesNotExist())
                    .andExpect(jsonPath("$.tokens").doesNotExist())
                    .andReturn();

            String exportBody = exportResult.getResponse().getContentAsString();
            assertFalse(exportBody.contains("passwordHash"));
            assertFalse(exportBody.contains("auth_tokens"));
            assertFalse(exportBody.contains(exportUser.getPasswordHash()));

            verify(emailService).sendDataExportConfirmationEmail("gdpr-export@example.com", "Ada");

            // Account deletion also succeeds cleanly with email notification wired when SMTP is unconfigured
            mockMvc.perform(delete("/api/auth/me")
                            .header("Authorization", "Bearer " + exportToken)
                            .contentType(MediaType.APPLICATION_JSON)
                            .content("""
                                    {
                                      "password": "exportPassword123"
                                    }
                                    """))
                    .andExpect(status().isOk())
                    .andExpect(content().string("User deleted successfully"));

            verify(atsCleanupService).purgeUserData(exportUser.getId());
            verify(emailService).sendAccountDeletedEmail("gdpr-export@example.com", "Ada");
            assertFalse(userRepository.findById(exportUser.getId()).isPresent());
        } finally {
            userRepository.deleteById(exportUser.getId());
            authTokenRepository.deleteByUserId(exportUser.getId());
        }
    }
}
