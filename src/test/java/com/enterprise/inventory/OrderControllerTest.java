package com.enterprise.inventory;

import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.autoconfigure.web.servlet.AutoConfigureMockMvc;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.http.MediaType;
import org.springframework.test.web.servlet.MockMvc;
import org.springframework.transaction.annotation.Transactional;

@SpringBootTest
@AutoConfigureMockMvc
@Transactional
class OrderControllerTest {

    @Autowired private MockMvc mockMvc;

    @Test
    void createsOrderWith201() throws Exception {
        String body = """
                {"shopName": "Murugan Stores", "warehouseId": 1,
                 "items": [{"productId": 3, "quantity": 2}]}
                """;
        mockMvc.perform(post("/api/v1/orders").contentType(MediaType.APPLICATION_JSON).content(body))
                .andExpect(status().isCreated())
                .andExpect(jsonPath("$.orderNumber").exists())
                .andExpect(jsonPath("$.items[0].sku").value("STP-003"))
                .andExpect(jsonPath("$.totalAmount").value(96.0));
    }

    @Test
    void rejectsOrderWithoutItems() throws Exception {
        String body = """
                {"shopName": "Murugan Stores", "warehouseId": 1, "items": []}
                """;
        mockMvc.perform(post("/api/v1/orders").contentType(MediaType.APPLICATION_JSON).content(body))
                .andExpect(status().isBadRequest())
                .andExpect(jsonPath("$.error").exists());
    }

    @Test
    void rejectsZeroQuantity() throws Exception {
        String body = """
                {"shopName": "Murugan Stores", "warehouseId": 1,
                 "items": [{"productId": 3, "quantity": 0}]}
                """;
        mockMvc.perform(post("/api/v1/orders").contentType(MediaType.APPLICATION_JSON).content(body))
                .andExpect(status().isBadRequest());
    }

    @Test
    void insufficientStockReturns400WithReason() throws Exception {
        String body = """
                {"shopName": "Velan Store", "warehouseId": 3,
                 "items": [{"productId": 3, "quantity": 100000}]}
                """;
        mockMvc.perform(post("/api/v1/orders").contentType(MediaType.APPLICATION_JSON).content(body))
                .andExpect(status().isBadRequest())
                .andExpect(jsonPath("$.error").value(org.hamcrest.Matchers.containsString("Insufficient stock")));
    }

    @Test
    void listsOrders() throws Exception {
        mockMvc.perform(get("/api/v1/orders")).andExpect(status().isOk());
    }
}
