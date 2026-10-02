package com.enterprise.inventory.controller;

import java.util.List;

import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RestController;

import com.enterprise.inventory.dto.LowStockAlertDto;
import com.enterprise.inventory.service.AlertService;

@RestController
@RequestMapping("/api/v1/alerts")
public class AlertController {

    private final AlertService alertService;

    public AlertController(AlertService alertService) {
        this.alertService = alertService;
    }

    @GetMapping("/low-stock")
    public ResponseEntity<List<LowStockAlertDto>> lowStock() {
        return ResponseEntity.ok(alertService.getLowStockAlerts());
    }
}