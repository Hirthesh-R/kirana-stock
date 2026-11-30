package com.enterprise.inventory.dto;

import java.util.List;

import jakarta.validation.Valid;
import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.NotEmpty;
import jakarta.validation.constraints.NotNull;
import jakarta.validation.constraints.Positive;
import jakarta.validation.constraints.Size;

public record CreateOrderRequest(
        @NotBlank @Size(max = 120) String shopName,
        @NotNull Long warehouseId,
        @NotEmpty @Valid List<Line> items,
        String source,
        @Size(max = 2000) String rawText) {

    public record Line(
            @NotNull Long productId,
            @NotNull @Positive Integer quantity) {
    }
}
