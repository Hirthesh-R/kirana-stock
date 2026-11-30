package com.enterprise.inventory.ai;

import java.util.List;

/** What the AI extracted, plus the model that actually answered (after any fallback). */
public record ExtractionResult(List<ExtractedLine> lines, String model) {
}
