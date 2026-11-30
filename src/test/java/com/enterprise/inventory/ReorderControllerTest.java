package com.enterprise.inventory;

import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.autoconfigure.web.servlet.AutoConfigureMockMvc;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.test.web.servlet.MockMvc;

@SpringBootTest
@AutoConfigureMockMvc
class ReorderControllerTest {

    @Autowired private MockMvc mockMvc;

    @Test
    void listsSuggestionsMostUrgentFirst() throws Exception {
        mockMvc.perform(get("/api/v1/reorder/suggestions"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$[0].urgency").value("CRITICAL"))
                .andExpect(jsonPath("$[0].suggestedQuantity").isNumber())
                .andExpect(jsonPath("$[?(@.sku == 'STP-003' && @.warehouseCode == 'CHN-VEL-03')]").exists());
    }
}
