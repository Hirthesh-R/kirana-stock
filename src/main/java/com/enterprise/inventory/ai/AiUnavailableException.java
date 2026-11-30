package com.enterprise.inventory.ai;

/** The AI service is not configured or every model failed; mapped to HTTP 503. */
public class AiUnavailableException extends RuntimeException {

    public AiUnavailableException(String message) {
        super(message);
    }
}
