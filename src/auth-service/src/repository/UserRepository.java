package com.ats.auth.repository;

import com.ats.auth.document.User;
import org.springframework.data.mongodb.repository.MongoRepository;
import java.time.LocalDateTime;
import java.util.UUID;

// Spring Data MongoDB automatically generates queries from these method names
public interface UserRepository extends MongoRepository<User, UUID> {
    User findByEmail(String email);
    boolean existsByEmail(String email);
    long countByRole(String role);
    long countByEmailVerifiedTrue();
    long countByActiveFalse();
    long countByCreatedAtGreaterThanEqual(LocalDateTime since);
    long countByLastLoginAtGreaterThanEqual(LocalDateTime since);
}

