package com.enterprise.inventory.ai;

/** One item the AI found in a chat message. productId is null when nothing in the catalogue matched. */
public record ExtractedLine(String text, Long productId, int quantity) {
}
