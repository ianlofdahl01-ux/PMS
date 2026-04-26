export type PrescriptionStatus =
  | "received"
  | "under_review"
  | "payment_pending"
  | "ready_for_fulfillment"
  | "shipped";

export type PrescriptionWorkflowState = "pending" | "in_progress" | "paused" | "blocked";

export type PrescriptionCreatedEvent = {
  type: "prescription.created";
  payload: {
    prescriptionId: string;
    patientId: string;
    createdAt: string;
  };
};

export type PrescriptionProviderReceivedEvent = {
  type: "prescription.provider_received";
  payload: {
    prescriptionId: string;
    patientId: string;
    receivedAt: string;
    sourceChannel: "provider_portal" | "ehr" | "fax" | "phone" | "api" | "other";
    sourceLabel?: string;
    externalReferenceId?: string;
    prescriberName?: string;
    practiceName?: string;
    npi?: string;
    prescriberEmail?: string;
  };
};

export type PrescriptionStatusChangedEvent = {
  type: "prescription.status_changed";
  payload: {
    prescriptionId: string;
    patientId: string;
    status: PrescriptionStatus;
    updatedAt: string;
    note?: string;
  };
};

export type AuditLogEntry = {
  id: string;
  actorId: string;
  actorRole: "pharmacist" | "admin" | "user";
  action:
    | "pharmacist.queue_viewed"
    | "prescription.status_updated"
    | "prescription.workflow_updated"
    | "prescription.supplier_outreach_attempt_logged"
    | "prescription.inventory_resolved"
    | "prescription.scheduling_outreach_attempt_logged"
    | "prescription.scheduling_fulfillment_resolved"
    | "prescription.carrier_outreach_attempt_logged"
    | "prescription.shipment_resolved"
    | "prescription.prescriber_outreach_attempt_logged"
    | "prescription.prescriber_resolved"
    | "prescription.provider_responded"
    | "prescription.supplier_outreach_attempt_logged"
    | "prescription.inventory_resolved"
    | "prescription.payer_outreach_attempt_logged"
    | "prescription.insurance_resolved"
    | "prescription.outreach_attempt_logged"
    | "prescription.outreach_resolved"
    | "prescription.refill_requested"
    | "prescription.refill_reviewed"
    | "prescription.patient_responded"
    | "prescription.patient_response_reminder_sent"
    | "prescription.patient_response_escalated"
    | "prescription.claimed"
    | "prescription.reassigned"
    | "prescription.provider_received"
    | "prescription.released"
    | "prescription.handoff_acknowledged"
    | "prescription.shipment_progress_updated"
    | "operations.analytics_thresholds_updated"
    | "operations.workflow_policy_updated"
    | "user.invitation_accepted"
    | "user.password_reset_completed"
    | "patient.notification_preferences_updated";
  targetType: "queue" | "prescription" | "user" | "settings";
  targetId: string;
  details: Record<string, string>;
  createdAt: string;
};

export type DomainEvent =
  | {
      id: string;
      eventType: "prescription.created";
      aggregateType: "prescription";
      aggregateId: string;
      payload: {
        prescriptionId: string;
        patientId: string;
        createdAt: string;
      };
      createdAt: string;
    }
  | {
      id: string;
      eventType: "prescription.provider_received";
      aggregateType: "prescription";
      aggregateId: string;
      payload: {
        prescriptionId: string;
        patientId: string;
        receivedAt: string;
        sourceChannel: "provider_portal" | "ehr" | "fax" | "phone" | "api" | "other";
        sourceLabel?: string;
        externalReferenceId?: string;
        prescriberName?: string;
        practiceName?: string;
        npi?: string;
        prescriberEmail?: string;
      };
      createdAt: string;
    }
  | {
      id: string;
      eventType: "prescription.status_changed";
      aggregateType: "prescription";
      aggregateId: string;
      payload: {
        prescriptionId: string;
        patientId: string;
        fromStatus: PrescriptionStatus;
        toStatus: PrescriptionStatus;
        updatedAt: string;
        note?: string;
        shipmentCarrier?: string;
        trackingNumber?: string;
        estimatedDeliveryDate?: string;
        shippedAt?: string;
      };
      createdAt: string;
    }
  | {
      id: string;
      eventType: "prescription.shipment_progress_updated";
      aggregateType: "prescription";
      aggregateId: string;
      payload: {
        prescriptionId: string;
        patientId: string;
        shipmentProgress: "label_created" | "in_transit" | "out_for_delivery" | "delivered";
        updatedAt: string;
        note?: string;
        deliveredAt?: string;
      };
      createdAt: string;
    }
  | {
      id: string;
      eventType: "prescription.workflow_updated";
      aggregateType: "prescription";
      aggregateId: string;
      payload: {
        prescriptionId: string;
        patientId: string;
        fromWorkflowState: PrescriptionWorkflowState;
        toWorkflowState: PrescriptionWorkflowState;
        reason?: string;
        insuranceIssueSubtype?: string;
        prescriberIssueSubtype?: string;
        inventoryIssueSubtype?: string;
        schedulingFulfillmentIssueSubtype?: string;
        shipmentIssueSubtype?: string;
        note?: string;
        patientFacingAsk?: string;
        snoozedUntil?: string;
        updatedAt: string;
        updatedBy: string;
      };
      createdAt: string;
    }
  | {
      id: string;
      eventType: "prescription.supplier_outreach_attempt_logged";
      aggregateType: "prescription";
      aggregateId: string;
      payload: {
        prescriptionId: string;
        patientId: string;
        inventoryIssueSubtype?: "manufacturer_backorder" | "local_out_of_stock" | "cold_chain_delay" | "partial_fill_only" | "ndc_substitution_review" | "supplier_delay" | "damaged_inventory" | "other";
        channel: "phone" | "portal" | "email" | "wholesaler_api" | "other";
        note: string;
        attemptedAt: string;
        attemptedBy: string;
      };
      createdAt: string;
    }
  | {
      id: string;
      eventType: "prescription.inventory_resolved";
      aggregateType: "prescription";
      aggregateId: string;
      payload: {
        prescriptionId: string;
        patientId: string;
        inventoryIssueSubtype?: "manufacturer_backorder" | "local_out_of_stock" | "cold_chain_delay" | "partial_fill_only" | "ndc_substitution_review" | "supplier_delay" | "damaged_inventory" | "other";
        resolution: "stock_confirmed" | "restock_eta_confirmed" | "partial_fill_available" | "substitution_available" | "inventory_unavailable" | "patient_action_required";
        note?: string;
        patientFacingAsk?: string;
        channel?: "phone" | "portal" | "email" | "wholesaler_api" | "other";
        resolvedAt: string;
        resolvedBy: string;
      };
      createdAt: string;
    }
  | {
      id: string;
      eventType: "prescription.prescriber_outreach_attempt_logged";
      aggregateType: "prescription";
      aggregateId: string;
      payload: {
        prescriptionId: string;
        patientId: string;
        prescriberIssueSubtype?: "clarification_needed" | "therapy_change_request" | "missing_signature" | "dosage_verification" | "refill_approval" | "substitution_approval" | "patient_safety_question" | "other";
        channel: "phone" | "fax" | "ehr" | "email" | "other";
        note: string;
        attemptedAt: string;
        attemptedBy: string;
      };
      createdAt: string;
    }
  | {
      id: string;
      eventType: "prescription.prescriber_resolved";
      aggregateType: "prescription";
      aggregateId: string;
      payload: {
        prescriptionId: string;
        patientId: string;
        prescriberIssueSubtype?: "clarification_needed" | "therapy_change_request" | "missing_signature" | "dosage_verification" | "refill_approval" | "substitution_approval" | "patient_safety_question" | "other";
        resolution: "clarification_received" | "change_approved" | "refill_approved" | "prescriber_denied" | "patient_action_required";
        note?: string;
        patientFacingAsk?: string;
        channel?: "phone" | "fax" | "ehr" | "email" | "other";
        resolvedAt: string;
        resolvedBy: string;
      };
      createdAt: string;
    }
  | {
      id: string;
      eventType: "prescription.provider_responded";
      aggregateType: "prescription";
      aggregateId: string;
      payload: {
        prescriptionId: string;
        patientId: string;
        recipientAddress: string;
        message: string;
        respondedAt: string;
        responseChannel: "provider_portal" | "ehr" | "fax" | "phone" | "api" | "other";
      };
      createdAt: string;
    }
  | {
      id: string;
      eventType: "prescription.payer_outreach_attempt_logged";
      aggregateType: "prescription";
      aggregateId: string;
      payload: {
        prescriptionId: string;
        patientId: string;
        insuranceIssueSubtype?: "prior_authorization" | "coverage_denied" | "formulary_exception" | "step_therapy" | "plan_limit" | "coordination_of_benefits" | "member_info_mismatch" | "other";
        channel: "phone" | "fax" | "portal" | "email" | "other";
        note: string;
        attemptedAt: string;
        attemptedBy: string;
      };
      createdAt: string;
    }
  | {
      id: string;
      eventType: "prescription.insurance_resolved";
      aggregateType: "prescription";
      aggregateId: string;
      payload: {
        prescriptionId: string;
        patientId: string;
        insuranceIssueSubtype?: "prior_authorization" | "coverage_denied" | "formulary_exception" | "step_therapy" | "plan_limit" | "coordination_of_benefits" | "member_info_mismatch" | "other";
        resolution: "approved_by_payer" | "authorization_approved" | "alternate_benefit_found" | "coverage_denied" | "patient_action_required";
        note?: string;
        patientFacingAsk?: string;
        channel?: "phone" | "fax" | "portal" | "email" | "other";
        resolvedAt: string;
        resolvedBy: string;
      };
      createdAt: string;
    }
  | {
      id: string;
      eventType: "prescription.scheduling_outreach_attempt_logged";
      aggregateType: "prescription";
      aggregateId: string;
      payload: {
        prescriptionId: string;
        patientId: string;
        schedulingFulfillmentIssueSubtype?:
          | "delivery_window_coordination"
          | "pickup_appointment_needed"
          | "address_confirmation"
          | "signature_requirement"
          | "courier_capacity_delay"
          | "weather_disruption"
          | "missed_handoff"
          | "other";
        channel: "courier" | "phone" | "sms" | "email" | "portal" | "other";
        note: string;
        attemptedAt: string;
        attemptedBy: string;
      };
      createdAt: string;
    }
  | {
      id: string;
      eventType: "prescription.scheduling_fulfillment_resolved";
      aggregateType: "prescription";
      aggregateId: string;
      payload: {
        prescriptionId: string;
        patientId: string;
        schedulingFulfillmentIssueSubtype?:
          | "delivery_window_coordination"
          | "pickup_appointment_needed"
          | "address_confirmation"
          | "signature_requirement"
          | "courier_capacity_delay"
          | "weather_disruption"
          | "missed_handoff"
          | "other";
        resolution:
          | "delivery_scheduled"
          | "pickup_scheduled"
          | "address_confirmed"
          | "rescheduled_after_miss"
          | "unable_to_schedule"
          | "patient_action_required";
        note?: string;
        patientFacingAsk?: string;
        channel?: "courier" | "phone" | "sms" | "email" | "portal" | "other";
        resolvedAt: string;
        resolvedBy: string;
      };
      createdAt: string;
    }
  | {
      id: string;
      eventType: "prescription.carrier_outreach_attempt_logged";
      aggregateType: "prescription";
      aggregateId: string;
      payload: {
        prescriptionId: string;
        patientId: string;
        shipmentIssueSubtype?:
          | "carrier_scan_missing"
          | "delivery_failed"
          | "damaged_in_transit"
          | "temperature_excursion"
          | "returned_to_sender"
          | "signature_failed"
          | "other";
        channel: "carrier_portal" | "phone" | "email" | "patient" | "other";
        note: string;
        attemptedAt: string;
        attemptedBy: string;
      };
      createdAt: string;
    }
  | {
      id: string;
      eventType: "prescription.shipment_resolved";
      aggregateType: "prescription";
      aggregateId: string;
      payload: {
        prescriptionId: string;
        patientId: string;
        shipmentIssueSubtype?:
          | "carrier_scan_missing"
          | "delivery_failed"
          | "damaged_in_transit"
          | "temperature_excursion"
          | "returned_to_sender"
          | "signature_failed"
          | "other";
        resolution:
          | "tracking_restored"
          | "redelivery_scheduled"
          | "pickup_converted"
          | "replacement_required"
          | "returned_to_sender_confirmed"
          | "patient_action_required";
        note?: string;
        patientFacingAsk?: string;
        channel?: "carrier_portal" | "phone" | "email" | "patient" | "other";
        resolvedAt: string;
        resolvedBy: string;
      };
      createdAt: string;
    }
  | {
      id: string;
      eventType: "prescription.outreach_attempt_logged";
      aggregateType: "prescription";
      aggregateId: string;
      payload: {
        prescriptionId: string;
        patientId: string;
        channel: "phone" | "sms" | "email" | "portal" | "other";
        note: string;
        attemptedAt: string;
        attemptedBy: string;
      };
      createdAt: string;
    }
  | {
      id: string;
      eventType: "prescription.outreach_resolved";
      aggregateType: "prescription";
      aggregateId: string;
      payload: {
        prescriptionId: string;
        patientId: string;
        resolution: "resolved_after_reply" | "closed_alternate_channel" | "unable_to_reach";
        note?: string;
        channel?: "phone" | "sms" | "email" | "portal" | "other";
        resolvedAt: string;
        resolvedBy: string;
      };
      createdAt: string;
    }
  | {
      id: string;
      eventType: "prescription.refill_requested";
      aggregateType: "prescription";
      aggregateId: string;
      payload: {
        prescriptionId: string;
        patientId: string;
        quantity: number;
        note: string;
        requestedAt: string;
      };
      createdAt: string;
    }
  | {
      id: string;
      eventType: "prescription.refill_reviewed";
      aggregateType: "prescription";
      aggregateId: string;
      payload: {
        prescriptionId: string;
        patientId: string;
        reviewedAt: string;
        reviewedBy: string;
      };
      createdAt: string;
    }
  | {
      id: string;
      eventType: "prescription.patient_responded";
      aggregateType: "prescription";
      aggregateId: string;
      payload: {
        prescriptionId: string;
        patientId: string;
        previousWorkflowState: PrescriptionWorkflowState;
        responseKind: "patient_response" | "payment_follow_up" | "shipment_confirmation";
        message: string;
        respondedAt: string;
      };
      createdAt: string;
    }
  | {
      id: string;
      eventType: "prescription.patient_response_reminder_sent";
      aggregateType: "prescription";
      aggregateId: string;
      payload: {
        prescriptionId: string;
        patientId: string;
        workflowUpdatedAt: string;
        reminderNumber: number;
        remindedAt: string;
      };
      createdAt: string;
    }
  | {
      id: string;
      eventType: "prescription.patient_response_escalated";
      aggregateType: "prescription";
      aggregateId: string;
      payload: {
        prescriptionId: string;
        patientId: string;
        workflowUpdatedAt: string;
        reminderCount: number;
        escalatedAt: string;
      };
      createdAt: string;
    }
  | {
      id: string;
      eventType: "prescription.escalated";
      aggregateType: "prescription";
      aggregateId: string;
      payload: {
        prescriptionId: string;
        patientId: string;
        workflowState: PrescriptionWorkflowState;
        escalationKind: "stale_blocked" | "stale_paused";
        reason?: string;
        note?: string;
        workflowUpdatedAt?: string;
        escalatedAt: string;
      };
      createdAt: string;
    }
  | {
      id: string;
      eventType: "prescription.reassigned";
      aggregateType: "prescription";
      aggregateId: string;
      payload: {
        prescriptionId: string;
        patientId: string;
        medicationName: string;
        previousOwner: string;
        nextOwner: string;
        note: string;
        reassignedAt: string;
      };
      createdAt: string;
    }
  | {
      id: string;
      eventType: "pharmacist.authenticated";
      aggregateType: "user";
      aggregateId: string;
      payload: {
        userId: string;
        username: string;
        role: "pharmacist" | "admin";
        authenticatedAt: string;
      };
      createdAt: string;
    }
  | {
      id: string;
      eventType: "user.created";
      aggregateType: "user";
      aggregateId: string;
      payload: {
        userId: string;
        username: string;
        role: "pharmacist" | "admin";
        createdAt: string;
      };
      createdAt: string;
    }
  | {
      id: string;
      eventType: "user.invited";
      aggregateType: "user";
      aggregateId: string;
      payload: {
        userId: string;
        username: string;
        role: "pharmacist" | "admin";
        inviteUrl: string;
        invitedAt: string;
      };
      createdAt: string;
    }
  | {
      id: string;
      eventType: "user.password_reset_requested";
      aggregateType: "user";
      aggregateId: string;
      payload: {
        userId: string;
        username: string;
        resetUrl: string;
        requestedAt: string;
      };
      createdAt: string;
    }
  | {
      id: string;
      eventType: "user.invitation_accepted";
      aggregateType: "user";
      aggregateId: string;
      payload: {
        userId: string;
        username: string;
        acceptedAt: string;
      };
      createdAt: string;
    }
  | {
      id: string;
      eventType: "user.password_reset_completed";
      aggregateType: "user";
      aggregateId: string;
      payload: {
        userId: string;
        username: string;
        completedAt: string;
      };
      createdAt: string;
    };
