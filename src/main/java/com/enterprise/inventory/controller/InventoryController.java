package com.enterprise.inventory.controller;

import java.time.format.DateTimeFormatter;
import java.util.List;

import org.springframework.http.HttpHeaders;
import org.springframework.http.MediaType;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.RestController;

import com.enterprise.inventory.dto.AdjustmentRequest;
import com.enterprise.inventory.dto.HeatmapCellDto;
import com.enterprise.inventory.dto.TransferRequest;
import com.enterprise.inventory.model.InventoryStock;
import com.enterprise.inventory.model.StockLedger;
import com.enterprise.inventory.service.InventoryService;

import jakarta.validation.Valid;

@RestController
@RequestMapping("/api/v1/inventory")
public class InventoryController {

    private final InventoryService inventoryService;

    public InventoryController(InventoryService inventoryService) {
        this.inventoryService = inventoryService;
    }

    @GetMapping("/heatmap")
    public ResponseEntity<List<HeatmapCellDto>> heatmap() {
        return ResponseEntity.ok(inventoryService.getHeatmap());
    }

    @GetMapping("/stocks")
    public ResponseEntity<List<InventoryStock>> stocks(@RequestParam Long warehouseId,
                                                       @RequestParam String category) {
        return ResponseEntity.ok(inventoryService.getStocks(warehouseId, category));
    }

    @PostMapping("/transfer")
    public ResponseEntity<List<InventoryStock>> transfer(@Valid @RequestBody TransferRequest request) {
        return ResponseEntity.ok(inventoryService.transfer(request));
    }

    @PostMapping("/adjust")
    public ResponseEntity<InventoryStock> adjust(@Valid @RequestBody AdjustmentRequest request) {
        return ResponseEntity.ok(inventoryService.adjust(request));
    }

    @GetMapping("/ledger")
    public ResponseEntity<List<StockLedger>> ledger() {
        return ResponseEntity.ok(inventoryService.getLedger());
    }

    @GetMapping("/export/csv")
    public ResponseEntity<String> exportCsv() {
        DateTimeFormatter formatter = DateTimeFormatter.ofPattern("yyyy-MM-dd HH:mm:ss");
        StringBuilder csv = new StringBuilder();
        csv.append("Timestamp,Product SKU,Source Warehouse,Destination Warehouse,Movement Type,Quantity\n");

        for (StockLedger entry : inventoryService.getLedger()) {
            csv.append(entry.getCreatedAt().format(formatter)).append(',')
               .append(entry.getProduct().getSku()).append(',')
               .append(entry.getSourceWarehouse() == null ? "" : entry.getSourceWarehouse().getCode()).append(',')
               .append(entry.getDestinationWarehouse() == null ? "" : entry.getDestinationWarehouse().getCode()).append(',')
               .append(entry.getMovementType()).append(',')
               .append(entry.getQuantity()).append('\n');
        }

        return ResponseEntity.ok()
                .header(HttpHeaders.CONTENT_DISPOSITION, "attachment; filename=\"stock_movements.csv\"")
                .contentType(MediaType.parseMediaType("text/csv"))
                .body(csv.toString());
    }
}