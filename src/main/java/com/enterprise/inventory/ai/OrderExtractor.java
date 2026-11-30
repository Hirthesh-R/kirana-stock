package com.enterprise.inventory.ai;

import java.util.List;

import com.enterprise.inventory.model.Product;

/** Turns a free-text order message into structured lines. Implemented with Gemini; replaced by a fake in tests. */
public interface OrderExtractor {

    ExtractionResult extract(String message, List<Product> catalogue);
}
