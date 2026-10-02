package com.enterprise.inventory.dto;

import jakarta.validation.constraints.NotNull;

public record AdjustmentRequest(
        @NotNull Long warehouseId,
        @NotNull Long productId,
        @NotNull Integer deltaQuantity,
        String reason) {
}