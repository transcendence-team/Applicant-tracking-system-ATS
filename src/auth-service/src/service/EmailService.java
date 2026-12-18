package com.ats.auth.service;

import lombok.RequiredArgsConstructor;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.mail.SimpleMailMessage;
import org.springframework.mail.javamail.JavaMailSender;
import org.springframework.stereotype.Service;

import java.util.concurrent.CompletableFuture;

@Service
@RequiredArgsConstructor
public class EmailService {

    private static final Logger log = LoggerFactory.getLogger(EmailService.class);

    private final JavaMailSender mailSender;

    @Value("${spring.mail.username:}")
    private String mailUsername;

    @Value("${app.base-url:https://localhost}")
    private String appBaseUrl;

    public void sendVerificationEmail(String toEmail, String firstName, String rawToken) {
        String link = appBaseUrl + "/login?verifyToken=" + rawToken;
        String subject = "Confirm Your ATS Email Address";
        String body = "Hi " + firstName + ",\n\n"
                + "Thanks for registering! Please confirm your email address by clicking the link below:\n"
                + link + "\n\n"
                + "This link will expire in 24 hours.";

        sendAsync(toEmail, subject, body);
    }

    public void sendPasswordResetEmail(String toEmail, String firstName, String rawToken) {
        String link = appBaseUrl + "/reset-password?token=" + rawToken;
        String subject = "Reset Your ATS Password";
        String body = "Hi " + firstName + ",\n\n"
                + "We received a request to reset your password. Click the link below to choose a new password:\n"
                + link + "\n\n"
                + "This link will expire in 30 minutes. If you didn't request this, you can safely ignore this email.";

        sendAsync(toEmail, subject, body);
    }

    public void sendRandomPasswordForOAuth(String toEmail, String firstName, String tempPassword) {
        String subject = "Welcome to ATS — Your Temporary Password";
        String body = "Hi " + firstName + ",\n\n"
                + "Your ATS account was created via 42 Intra.\n"
                + "Temporary password: " + tempPassword + "\n\n"
                + "You can sign in anytime using 42 Intra, or sign in with your email (" + toEmail + ") "
                + "and this password — and change it whenever you like in your account settings.";

        sendAsync(toEmail, subject, body);
    }

    public void sendAdminCreatedAccountEmail(String toEmail, String firstName, String role, String password) {
        String loginUrl = appBaseUrl + "/login";
        String subject = "Welcome to ATS — Your Account Credentials";
        String body = "Hi " + firstName + ",\n\n"
                + "An administrator has created an ATS account for you.\n"
                + "Role: " + role + "\n"
                + "Email: " + toEmail + "\n"
                + "Password: " + password + "\n\n"
                + "You can sign in here: " + loginUrl + "\n\n"
                + "For your security, please change your password after signing in.";

        sendAsync(toEmail, subject, body);
    }

    public void sendAccountDeletedEmail(String toEmail, String firstName) {
        String greetingName = (firstName == null || firstName.isBlank()) ? "there" : firstName;
        String subject = "Your ATS Account Has Been Deleted";
        String body = "Hi " + greetingName + ",\n\n"
                + "This email confirms that your ATS account and personal data have been permanently erased "
                + "in accordance with GDPR.\n\n"
                + "The following data has been removed:\n"
                + "- Your account profile and login credentials\n"
                + "- Your uploaded resumes and profile avatar\n"
                + "- Your job applications and notifications\n\n"
                + "System audit logs referencing your account have been anonymized for compliance purposes.\n\n"
                + "If you did not request this deletion, please contact our support team immediately.";

        sendAsync(toEmail, subject, body);
    }

    public void sendDataExportConfirmationEmail(String toEmail, String firstName) {
        String greetingName = (firstName == null || firstName.isBlank()) ? "there" : firstName;
        String subject = "Your ATS Account Data Export Confirmation";
        String body = "Hi " + greetingName + ",\n\n"
                + "This email confirms that a copy of your personal ATS account data was recently exported.\n\n"
                + "If you initiated this request, no further action is needed.\n"
                + "If you did not request this export, please change your password immediately and contact support.";

        sendAsync(toEmail, subject, body);
    }

    private void sendAsync(String toEmail, String subject, String body) {
        if (mailUsername == null || mailUsername.isBlank()) {
            log.warn("MAIL_USERNAME not configured; skipping email '{}' for {}", subject, toEmail);
            return;
        }
        CompletableFuture.runAsync(() -> {
            try {
                SimpleMailMessage msg = new SimpleMailMessage();
                msg.setFrom(mailUsername);
                msg.setTo(toEmail);
                msg.setSubject(subject);
                msg.setText(body);
                mailSender.send(msg);
            } catch (Exception ex) {
                log.error("Failed to send email '{}' to {}: {}", subject, toEmail, ex.getMessage());
            }
        });
    }
}
