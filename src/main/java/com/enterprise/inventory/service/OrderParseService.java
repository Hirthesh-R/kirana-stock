package com.enterprise.inventory.service;

import java.math.BigDecimal;
import java.util.ArrayList;
import java.util.List;
import java.util.Map;
import java.util.function.Function;
import java.util.stream.Collectors;

import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import com.enterprise.inventory.ai.ExtractedLine;
import com.enterprise.inventory.ai.ExtractionResult;
import com.enterprise.inventory.ai.OrderExtractor;
import com.enterprise.inventory.dto.DraftOrderDto;
import com.enterprise.inventory.dto.ParseOrderRequest;
import com.enterprise.inventory.model.InventoryStock;
import com.enterprise.inventory.model.Product;
import com.enterprise.inventory.model.Warehouse;
import com.enterprise.inventory.repository.InventoryStockRepository;
import com.enterprise.inventory.repository.ProductRepository;
import com.enterprise.inventory.repository.WarehouseRepository;

/**
 * Turns a chat message into a draft order. The AI only suggests; this service re-checks every
 * suggestion against the real catalogue and stock, and never changes any data.
 */
@Service
public class OrderParseService {

    static final int MAX_QUANTITY = 1000;

    private final OrderExtractor extractor;
    private final ProductRepository productRepository;
    private final WarehouseRepository warehouseRepository;
    private final InventoryStockRepository stockRepository;

    public OrderParseService(OrderExtractor extractor, ProductRepository productRepository,
                             WarehouseRepository warehouseRepository, InventoryStockRepository stockRepository) {
        this.extractor = extractor;
        this.productRepository = productRepository;
        this.warehouseRepository = warehouseRepository;
        this.stockRepository = stockRepository;
    }

    @Transactional(readOnly = true)
    public DraftOrderDto parse(ParseOrderRequest request) {
        Warehouse warehouse = warehouseRepository.findById(request.warehouseId())
                .orElseThrow(() -> new IllegalArgumentException("Warehouse not found: " + request.warehouseId()));
        List<Product> catalogue = productRepository.findAll();
        Map<Long, Product> byId = catalogue.stream().collect(Collectors.toMap(Product::getId, Function.identity()));

        ExtractionResult result = extractor.extract(request.text().trim(), catalogue);

        List<DraftOrderDto.Line> lines = new ArrayList<>();
        BigDecimal total = BigDecimal.ZERO;
        boolean ready = !result.lines().isEmpty();

        for (ExtractedLine extracted : result.lines()) {
            Product product = extracted.productId() == null ? null : byId.get(extracted.productId());
            if (product == null) {
                // Covers "no match" and any id the model made up.
                lines.add(new DraftOrderDto.Line(extracted.text(), null, null, null, extracted.quantity(),
                        null, null, 0, "UNMATCHED"));
                ready = false;
                continue;
            }
            int available = stockRepository.findByWarehouseIdAndProductId(warehouse.getId(), product.getId())
                    .map(InventoryStock::getQuantityAvailable).orElse(0);
            int quantity = extracted.quantity();
            BigDecimal lineTotal = product.getUnitPrice().multiply(BigDecimal.valueOf(Math.max(quantity, 0)));

            String status;
            if (quantity < 1 || quantity > MAX_QUANTITY) {
                status = "CHECK_QUANTITY";
            } else if (quantity > available) {
                status = "SHORT";
            } else {
                status = "MATCHED";
                total = total.add(lineTotal);
            }
            if (!"MATCHED".equals(status)) {
                ready = false;
            }
            lines.add(new DraftOrderDto.Line(extracted.text(), product.getId(), product.getSku(), product.getName(),
                    quantity, product.getUnitPrice(), lineTotal, available, status));
        }

        return new DraftOrderDto(request.text(), warehouse.getId(), warehouse.getCode(), result.model(),
                lines, total, ready);
    }
}
