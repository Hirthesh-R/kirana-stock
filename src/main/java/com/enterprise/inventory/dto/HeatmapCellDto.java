package com.enterprise.inventory.dto;

public record HeatmapCellDto(
        String category,
        Long warehouseId,
        String warehouseCode,
        long totalUnits,
        String status) {
}