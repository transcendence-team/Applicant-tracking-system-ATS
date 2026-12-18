package com.ats.auth.service;

import com.ats.auth.AuthServiceApplication.ApiException;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.http.HttpStatus;
import org.springframework.http.client.JdkClientHttpRequestFactory;
import org.springframework.stereotype.Service;
import org.springframework.web.client.RestClient;
import org.springframework.web.client.RestClientException;

import java.net.http.HttpClient;
import java.util.UUID;

@Service
public class AtsCleanupService {

    private static final Logger log = LoggerFactory.getLogger(AtsCleanupService.class);
    private static final String INTERNAL_SECRET_HEADER = "X-Internal-Secret";

    // Force HTTP/1.1 so java.net.http.HttpClient does not send `Upgrade: h2c`
    // (Socket.io on ats-api destroys non-/api/ats/ws upgrade sockets).
    private final RestClient restClient = RestClient.builder()
            .requestFactory(new JdkClientHttpRequestFactory(
                    HttpClient.newBuilder().version(HttpClient.Version.HTTP_1_1).build()
            ))
            .build();

    @Value("${ats.api-url:http://ats-api:3000}")
    private String atsApiUrl;

    @Value("${internal.api-secret:}")
    private String internalApiSecret;

    public void purgeUserData(UUID userId) {
        if (internalApiSecret == null || internalApiSecret.isBlank()) {
            log.error("INTERNAL_API_SECRET is not configured; refusing to delete user {}", userId);
            throw new ApiException(
                    HttpStatus.INTERNAL_SERVER_ERROR,
                    "INTERNAL_CONFIG_ERROR",
                    "Internal service authentication is not configured"
            );
        }

        String baseUrl = atsApiUrl.replaceAll("/+$", "");
        try {
            restClient.delete()
                    .uri(baseUrl + "/internal/users/{userId}", userId)
                    .header(INTERNAL_SECRET_HEADER, internalApiSecret)
                    .retrieve()
                    .toBodilessEntity();
        } catch (RestClientException ex) {
            log.error("ATS cleanup failed for user {}: {}", userId, ex.getMessage());
            throw new ApiException(
                    HttpStatus.BAD_GATEWAY,
                    "ATS_CLEANUP_FAILED",
                    "Failed to clean up user data in ATS service; account was not deleted"
            );
        }
    }
}
