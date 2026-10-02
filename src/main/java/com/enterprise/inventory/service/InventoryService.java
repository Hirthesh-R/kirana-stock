package com.enterprise.inventory.service;

import java.util.ArrayList;
import java.util.List;

import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import com.enterprise.inventory.dto.AdjustmentRequest;
import com.enterprise.inventory.dto.HeatmapCellDto;
import com.enterprise.inventory.dto.TransferRequest;
import com.enterprise.inventory.model.InventoryStock;
import com.enterprise.inventory.model.Product;
import com.enterprise.inventory.model.StockLedger;
import com.enterprise.inventory.model.Warehouse;
import com.enterprise.inventory.repository.InventoryStockRepository;
import com.enterprise.inventory.repository.ProductRepository;
import com.enterprise.inventory.repository.StockLedgerRepository;
import com.enterprise.inventory.repository.WarehouseRepository;

@Service
public class InventoryService {

    private final InventoryStockRepository stockRepository;
    private final WarehouseRepository warehouseRepository;
    private final ProductRepository productRepository;
    private final StockLedgerRepository ledgerRepository;

    public InventoryService(InventoryStockRepository stockRepository,
                            WarehouseRepository warehouseRepository,
                            ProductRepository productRepository,
                            StockLedgerRepository ledgerRepository) {
        this.stockRepository = stockRepository;
        this.warehouseRepository = warehouseRepository;
        this.productRepository = productRepository;
        this.ledgerRepository = ledgerRepository;
    }

    // ---------- Heatmap ----------

    public List<HeatmapCellDto> getHeatmap() {
        List<InventoryStock> stocks = stockRepository.findAll();
        List<Warehouse> warehouses = warehouseRepository.findAll();
        List<String> categories = productRepository.findAll().stream()
                .map(Product::getCategory)
                .distinct()
                .sorted()
                .toList();

        List<HeatmapCellDto> cells = new ArrayList<>();
        for (String category : categories) {
            for (Warehouse warehouse : warehouses) {
                List<InventoryStock> cellStocks = stocks.stream()
                        .filter(s -> s.getWarehouse().getId().equals(warehouse.getId()))
                        .filter(s -> s.getProduct().getCategory().equals(category))
                        .toList();
                long total = cellStocks.stream()
                        .mapToLong(InventoryStock::getQuantityAvailable)
                        .sum();
                cells.add(new HeatmapCellDto(category, warehouse.getId(),
                        warehouse.getCode(), total, cellStatus(cellStocks)));
            }
        }
        return cells;
    }

    // CRITICAL if any product is at or below half its threshold,
    // WARNING if any is at or below its threshold, otherwise HEALTHY
    private String cellStatus(List<InventoryStock> stocks) {
        String status = "HEALTHY";
        for (InventoryStock s : stocks) {
            int qty = s.getQuantityAvailable();
            int threshold = s.getProduct().getReorderThreshold();
            if (qty * 2 <= threshold) {
                return "CRITICAL";
            }
            if (qty <= threshold) {
                status = "WARNING";
            }
        }
        return status;
    }

    // ---------- Drill-down ----------

    public List<InventoryStock> getStocks(Long warehouseId, String category) {
        return stockRepository.findAll().stream()
                .filter(s -> s.getWarehouse().getId().equals(warehouseId))
                .filter(s -> s.getProduct().getCategory().equalsIgnoreCase(category))
                .toList();
    }

    // ---------- Transfer ----------

    @Transactional
    public List<InventoryStock> transfer(TransferRequest request) {
        if (request.sourceWarehouseId().equals(request.destinationWarehouseId())) {
            throw new IllegalArgumentException("Source and destination warehouse must be different");
        }

        InventoryStock source = stockRepository
                .findByWarehouseIdAndProductId(request.sourceWarehouseId(), request.productId())
                .orElseThrow(() -> new IllegalArgumentException("Source warehouse has no stock of this product"));

        if (source.getQuantityAvailable() < request.quantity()) {
            throw new IllegalArgumentException("Insufficient stock: only "
                    + source.getQuantityAvailable() + " units available");
        }

        InventoryStock destination = stockRepository
                .findByWarehouseIdAndProductId(request.destinationWarehouseId(), request.productId())
                .orElseGet(() -> newStock(request.destinationWarehouseId(), request.productId()));

        source.setQuantityAvailable(source.getQuantityAvailable() - request.quantity());
        destination.setQuantityAvailable(destination.getQuantityAvailable() + request.quantity());

        stockRepository.save(source);
        stockRepository.save(destination);

        writeLedger(source.getProduct(), source.getWarehouse(), destination.getWarehouse(),
                "TRANSFER", request.quantity());

        return List.of(source, destination);
    }

    // ---------- Adjustment ----------

    @Transactional
    public InventoryStock adjust(AdjustmentRequest request) {
        if (request.deltaQuantity() == 0) {
            throw new IllegalArgumentException("Adjustment quantity cannot be zero");
        }

        InventoryStock stock = stockRepository
                .findByWarehouseIdAndProductId(request.warehouseId(), request.productId())
                .orElseGet(() -> newStock(request.warehouseId(), request.productId()));

        int newQuantity = stock.getQuantityAvailable() + request.deltaQuantity();
        if (newQuantity < 0) {
            throw new IllegalArgumentException("Stock cannot go below zero");
        }

        stock.setQuantityAvailable(newQuantity);
        InventoryStock saved = stockRepository.save(stock);

        int amount = Math.abs(request.deltaQuantity());
        if (request.deltaQuantity() > 0) {
            writeLedger(saved.getProduct(), null, saved.getWarehouse(), "ADJUSTMENT", amount);
        } else {
            writeLedger(saved.getProduct(), saved.getWarehouse(), null, "ADJUSTMENT", amount);
        }
        return saved;
    }

    // ---------- Ledger ----------

    public List<StockLedger> getLedger() {
        return ledgerRepository.findAllByOrderByCreatedAtDesc();
    }

    // ---------- Helpers ----------

    private InventoryStock newStock(Long warehouseId, Long productId) {
        InventoryStock stock = new InventoryStock();
        stock.setWarehouse(warehouseRepository.findById(warehouseId)
                .orElseThrow(() -> new IllegalArgumentException("Warehouse not found: " + warehouseId)));
        stock.setProduct(productRepository.findById(productId)
                .orElseThrow(() -> new IllegalArgumentException("Product not found: " + productId)));
        stock.setQuantityAvailable(0);
        return stock;
    }

    private void writeLedger(Product product, Warehouse source, Warehouse destination,
                             String type, int quantity) {
        StockLedger entry = new StockLedger();
        entry.setProduct(product);
        entry.setSourceWarehouse(source);
        entry.setDestinationWarehouse(destination);
        entry.setMovementType(type);
        entry.setQuantity(quantity);
        ledgerRepository.save(entry);
    }
}