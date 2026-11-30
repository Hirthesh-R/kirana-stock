package com.enterprise.inventory.dto;

import java.math.BigDecimal;

/**
 * One product at one hub that should be reordered.
 * daysOfCover is null when the product has not sold in the window, so the rate is unknown.
 * urgency: CRITICAL (runs out before a delivery could arrive, or far below the reorder level) or HIGH.
 */
public record ReorderSuggestionDto(
        Long warehouseId,
        String warehouseCode,
        String warehouseName,
        Long productId,
        String sku,
        String productName,
        String category,
        int quantityAvailable,
        int reorderThreshold,
        BigDecimal avgDailySales,
        BigDecimal daysOfCover,
        int suggestedQuantity,
        BigDecimal estimatedCost,
        String urgency,
        String reason) {
}
