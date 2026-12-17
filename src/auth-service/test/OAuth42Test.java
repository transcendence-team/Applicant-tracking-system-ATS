package com.ats.auth;

import com.ats.auth.api.OAuth42;
import com.ats.auth.repository.UserRepository;
import com.ats.auth.service.AuthHelper;
import com.ats.auth.service.EmailService;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.http.MediaType;
import org.springframework.security.crypto.password.PasswordEncoder;
import org.springframework.test.util.ReflectionTestUtils;
import org.springframework.test.web.servlet.MockMvc;
import org.springframework.test.web.servlet.setup.MockMvcBuilders;

import static org.hamcrest.Matchers.containsString;
import static org.mockito.Mockito.mock;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

class OAuth42Test {

    private OAuth42 controller;
    private MockMvc mockMvc;

    @BeforeEach
    void setUp() {
        controller = new OAuth42(
                mock(UserRepository.class),
                mock(PasswordEncoder.class),
                mock(EmailService.class),
                mock(AuthHelper.class)
        );
        mockMvc = MockMvcBuilders.standaloneSetup(controller)
                .setControllerAdvice(new AuthServiceApplication())
                .build();
    }

    @Test
    void returns503WhenCredentialsAreBlank() throws Exception {
        ReflectionTestUtils.setField(controller, "clientId", "");
        ReflectionTestUtils.setField(controller, "clientSecret", "");
        ReflectionTestUtils.setField(controller, "redirectUri", "https://localhost/login");

        mockMvc.perform(get("/api/auth/oauth/42"))
                .andExpect(status().isServiceUnavailable())
                .andExpect(jsonPath("$.error").value("OAUTH_NOT_CONFIGURED"))
                .andExpect(jsonPath("$.message").isNotEmpty());

        mockMvc.perform(post("/api/auth/oauth/42")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("""
                                {
                                  "code": "sample-code"
                                }
                                """))
                .andExpect(status().isServiceUnavailable())
                .andExpect(jsonPath("$.error").value("OAUTH_NOT_CONFIGURED"));
    }

    @Test
    void returns503WhenOnlyClientIdIsSet() throws Exception {
        ReflectionTestUtils.setField(controller, "clientId", "real-client-id");
        ReflectionTestUtils.setField(controller, "clientSecret", "   ");
        ReflectionTestUtils.setField(controller, "redirectUri", "https://localhost/login");

        mockMvc.perform(get("/api/auth/oauth/42"))
                .andExpect(status().isServiceUnavailable())
                .andExpect(jsonPath("$.error").value("OAUTH_NOT_CONFIGURED"));
    }

    @Test
    void returnsAuthorizeUrlWhenConfigured() throws Exception {
        ReflectionTestUtils.setField(controller, "clientId", "real-client-id");
        ReflectionTestUtils.setField(controller, "clientSecret", "real-client-secret");
        ReflectionTestUtils.setField(controller, "redirectUri", "https://localhost/login");

        mockMvc.perform(get("/api/auth/oauth/42"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.url", containsString("client_id=real-client-id")))
                .andExpect(jsonPath("$.url", containsString("redirect_uri=https://localhost/login")));
    }
}
