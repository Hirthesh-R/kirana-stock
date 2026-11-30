package com.enterprise.inventory.controller;

import java.util.List;

import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RestController;

import com.enterprise.inventory.dto.ReorderSuggestionDto;
import com.enterprise.inventory.service.ReorderService;

@RestController
@RequestMapping("/api/v1/reorder")
public class ReorderController {

    private final ReorderService reorderService;

    public ReorderController(ReorderService reorderService) {
        this.reorderService = reorderService;
    }

    /** Products to reorder, most urgent first. */
    @GetMapping("/suggestions")
    public ResponseEntity<List<ReorderSuggestionDto>> suggestions() {
        return ResponseEntity.ok(reorderService.suggestions());
    }
}
