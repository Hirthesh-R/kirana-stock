package com.enterprise.inventory;

import static org.assertj.core.api.Assertions.assertThat;
import static org.mockito.ArgumentMatchers.anyList;
import static org.mockito.ArgumentMatchers.anyString;
import static org.mockito.Mockito.when;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

import java.math.BigDecimal;
import java.util.List;

import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.autoconfigure.web.servlet.AutoConfigureMockMvc;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.http.MediaType;
import org.springframework.test.context.bean.override.mockito.MockitoBean;
import org.springframework.test.web.servlet.MockMvc;
import org.springframework.transaction.annotation.Transactional;

import com.enterprise.inventory.ai.AiUnavailableException;
import com.enterprise.inventory.ai.ExtractedLine;
import com.enterprise.inventory.ai.ExtractionResult;
import com.enterprise.inventory.ai.OrderExtractor;
import com.enterprise.inventory.dto.DraftOrderDto;
import com.enterprise.inventory.dto.ParseOrderRequest;
import com.enterprise.inventory.repository.InventoryStockRepository;
import com.enterprise.inventory.service.OrderParseService;

/**
 * The AI is replaced by a Mockito fake, so these tests check our own guardrails:
 * matching, pricing, stock checks, and rejecting product ids the model made up.
 * Product 3 = Sugar 1 kg (Rs 48), product 7 = Glucose Biscuits 250 g (Rs 30).
 */
@SpringBootTest
@AutoConfigureMockMvc
@Transactional
class OrderParseServiceTest {

    @MockitoBean private OrderExtractor extractor;
    @Autowired private OrderParseService parseService;
    @Autowired private InventoryStockRepository stockRepository;
    @Autowired private MockMvc mockMvc;

    private void aiReturns(ExtractedLine... lines) {
        when(extractor.extract(anyString(), anyList())).thenReturn(new ExtractionResult(List.of(lines), "fake-model"));
    }

    @Test
    void matchedLinesArePricedAndStockIsNotTouched() {
        int sugarBefore = stockRepository.findByWarehouseIdAndProductId(1L, 3L).orElseThrow().getQuantityAvailable();
        aiReturns(new ExtractedLine("2 kg sugar", 3L, 2), new ExtractedLine("5 parle-g", 7L, 5));

        DraftOrderDto draft = parseService.parse(new ParseOrderRequest("anna 2 kg sugar, 5 parle-g anuppunga", 1L));

        assertThat(draft.lines()).extracting(DraftOrderDto.Line::status).containsExactly("MATCHED", "MATCHED");
        assertThat(draft.estimatedTotal()).isEqualByComparingTo(new BigDecimal("246.00")); // 2 x 48 + 5 x 30
        assertThat(draft.readyToConfirm()).isTrue();
        assertThat(draft.model()).isEqualTo("fake-model");
        assertThat(stockRepository.findByWarehouseIdAndProductId(1L, 3L).orElseThrow().getQuantityAvailable())
                .isEqualTo(sugarBefore);
    }

    @Test
    void productIdInventedByTheModelIsRejected() {
        aiReturns(new ExtractedLine("2 maggi", 999L, 2));

        DraftOrderDto draft = parseService.parse(new ParseOrderRequest("2 maggi", 1L));

        assertThat(draft.lines().get(0).status()).isEqualTo("UNMATCHED");
        assertThat(draft.lines().get(0).productId()).isNull();
        assertThat(draft.readyToConfirm()).isFalse();
    }

    @Test
    void itemWithNoCatalogueMatchIsUnmatched() {
        aiReturns(new ExtractedLine("1 paneer", null, 1), new ExtractedLine("1 kg sugar", 3L, 1));

        DraftOrderDto draft = parseService.parse(new ParseOrderRequest("1 paneer, 1 kg sugar", 1L));

        assertThat(draft.lines()).extracting(DraftOrderDto.Line::status).containsExactly("UNMATCHED", "MATCHED");
        assertThat(draft.readyToConfirm()).isFalse();
    }

    @Test
    void notEnoughStockIsFlaggedShort() {
        aiReturns(new ExtractedLine("900 sugar", 3L, 900));

        DraftOrderDto draft = parseService.parse(new ParseOrderRequest("900 sugar", 3L)); // Velachery has 25

        assertThat(draft.lines().get(0).status()).isEqualTo("SHORT");
        assertThat(draft.lines().get(0).available()).isEqualTo(25);
        assertThat(draft.readyToConfirm()).isFalse();
    }

    @Test
    void implausibleQuantityNeedsChecking() {
        aiReturns(new ExtractedLine("sugar", 3L, 0));

        DraftOrderDto draft = parseService.parse(new ParseOrderRequest("sugar", 1L));

        assertThat(draft.lines().get(0).status()).isEqualTo("CHECK_QUANTITY");
    }

    @Test
    void parseEndpointReturnsDraft() throws Exception {
        aiReturns(new ExtractedLine("2 kg sugar", 3L, 2));

        mockMvc.perform(post("/api/v1/orders/parse").contentType(MediaType.APPLICATION_JSON)
                        .content("{\"text\": \"2 kg sugar\", \"warehouseId\": 1}"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.lines[0].sku").value("STP-003"))
                .andExpect(jsonPath("$.lines[0].status").value("MATCHED"))
                .andExpect(jsonPath("$.readyToConfirm").value(true));
    }

    @Test
    void aiUnavailableReturns503() throws Exception {
        when(extractor.extract(anyString(), anyList())).thenThrow(new AiUnavailableException("All Gemini models failed"));

        mockMvc.perform(post("/api/v1/orders/parse").contentType(MediaType.APPLICATION_JSON)
                        .content("{\"text\": \"2 kg sugar\", \"warehouseId\": 1}"))
                .andExpect(status().isServiceUnavailable())
                .andExpect(jsonPath("$.error").value("All Gemini models failed"));
    }
}
