package com.enterprise.inventory.service;

import java.math.BigDecimal;
import java.math.RoundingMode;
import java.time.LocalDateTime;
import java.util.ArrayList;
import java.util.Comparator;
import java.util.HashMap;
import java.util.List;
import java.util.Map;

import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import com.enterprise.inventory.dto.ReorderSuggestionDto;
import com.enterprise.inventory.model.InventoryStock;
import com.enterprise.inventory.model.Product;
import com.enterprise.inventory.repository.InventoryStockRepository;
import com.enterprise.inventory.repository.StockLedgerRepository;
import com.enterprise.inventory.repository.StockLedgerRepository.SalesTotal;

/**
 * Suggests what each hub should reorder, using recent sales from the stock ledger.
 *
 * For every product at every hub:
 *   average daily sales = units sold in the last 14 days / 14
 *   days of cover       = units in stock / average daily sales
 * It is flagged when it is at or below its reorder level, or will run out within a week.
 * The suggested quantity tops it up to two weeks of sales plus the reorder level as safety stock
 * (and at least twice the reorder level, for products that have not sold recently).
 */
@Service
@Transactional(readOnly = true)
public class ReorderService {

    static final int WINDOW_DAYS = 14;  // how much sales history to average over
    static final int LEAD_DAYS = 3;     // a supplier usually delivers within 3 days
    static final int WATCH_DAYS = 7;    // flag anything that runs out within a week
    static final int TARGET_DAYS = 14;  // reorder enough for two weeks of sales

    private final InventoryStockRepository stockRepository;
    private final StockLedgerRepository ledgerRepository;

    public ReorderService(InventoryStockRepository stockRepository, StockLedgerRepository ledgerRepository) {
        this.stockRepository = stockRepository;
        this.ledgerRepository = ledgerRepository;
    }

    public List<ReorderSuggestionDto> suggestions() {
        Map<String, Long> soldInWindow = new HashMap<>();
        for (SalesTotal total : ledgerRepository.sumSalesSince(LocalDateTime.now().minusDays(WINDOW_DAYS))) {
            soldInWindow.put(key(total.getWarehouseId(), total.getProductId()), total.getUnits());
        }

        List<ReorderSuggestionDto> result = new ArrayList<>();
        for (InventoryStock stock : stockRepository.findAll()) {
            Product product = stock.getProduct();
            int quantity = stock.getQuantityAvailable();
            int threshold = product.getReorderThreshold();

            long sold = soldInWindow.getOrDefault(key(stock.getWarehouse().getId(), product.getId()), 0L);
            double perDay = sold / (double) WINDOW_DAYS;
            Double cover = perDay > 0 ? quantity / perDay : null;

            boolean belowLevel = quantity <= threshold;
            boolean runningOut = cover != null && cover <= WATCH_DAYS;
            if (!belowLevel && !runningOut) {
                continue;
            }

            boolean critical = quantity * 2 <= threshold || (cover != null && cover <= LEAD_DAYS);
            int target = Math.max(2 * threshold, (int) Math.ceil(perDay * TARGET_DAYS) + threshold);
            int suggested = Math.max(0, target - quantity);

            result.add(new ReorderSuggestionDto(
                    stock.getWarehouse().getId(),
                    stock.getWarehouse().getCode(),
                    stock.getWarehouse().getName(),
                    product.getId(),
                    product.getSku(),
                    product.getName(),
                    product.getCategory(),
                    quantity,
                    threshold,
                    oneDecimal(perDay),
                    cover == null ? null : oneDecimal(cover),
                    suggested,
                    product.getUnitPrice().multiply(BigDecimal.valueOf(suggested)),
                    critical ? "CRITICAL" : "HIGH",
                    reason(perDay, cover, quantity, threshold)));
        }

        result.sort(Comparator
                .comparing((ReorderSuggestionDto s) -> "CRITICAL".equals(s.urgency()) ? 0 : 1)
                .thenComparing(ReorderSuggestionDto::daysOfCover, Comparator.nullsLast(Comparator.naturalOrder()))
                .thenComparingDouble(s -> s.quantityAvailable() / (double) Math.max(1, s.reorderThreshold())));
        return result;
    }

    private static String reason(double perDay, Double cover, int quantity, int threshold) {
        if (cover == null) {
            return "Below its reorder level of " + threshold + ", with no sales in the last " + WINDOW_DAYS + " days";
        }
        String left = cover < 1 ? "less than a day" : "about " + oneDecimal(cover).stripTrailingZeros().toPlainString() + " days";
        String text = "Sells about " + oneDecimal(perDay).stripTrailingZeros().toPlainString() + " a day, so "
                + left + " of stock left";
        return quantity <= threshold ? text + " (below its reorder level of " + threshold + ")" : text;
    }

    private static BigDecimal oneDecimal(double value) {
        return BigDecimal.valueOf(value).setScale(1, RoundingMode.HALF_UP);
    }

    private static String key(Long warehouseId, Long productId) {
        return warehouseId + ":" + productId;
    }
}
