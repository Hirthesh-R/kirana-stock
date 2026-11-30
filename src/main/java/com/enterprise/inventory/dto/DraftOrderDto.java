package com.enterprise.inventory.dto;

import java.math.BigDecimal;
import java.util.List;

/**
 * A draft order produced by the AI parser. Nothing has been deducted yet: a person reviews it
 * and then confirms it through POST /api/v1/orders with source AI_CHAT.
 */
public record DraftOrderDto(
        String rawText,
        Long warehouseId,
        String warehouseCode,
        String model,
        List<Line> lines,
        BigDecimal estimatedTotal,
        boolean readyToConfirm) {

    /**
     * status: MATCHED (in catalogue and in stock), SHORT (in catalogue, not enough stock),
     * UNMATCHED (no catalogue product), CHECK_QUANTITY (quantity missing or implausible).
     */
    public record Line(String text, Long productId, String sku, String name, int quantity,
                       BigDecimal unitPrice, BigDecimal lineTotal, int available, String status) {
    }
}
