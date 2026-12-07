"presentationRequestPolling": {
  "enabled": true,
  "interval": 30,
  "batchSize": 100,
  "concurrency": 5,
  "timeout": 10,
  "processingTimeout": 600,
  "errorThreshold": 10,
  "lockTimeout": 120,
  "shutdownTimeout": 30
}


CREATE TABLE presentation_request_status (
    session_id VARCHAR(128) NOT NULL,
    flow VARCHAR(16) NOT NULL,
    request_id UUID NOT NULL,
    group_id VARCHAR(128) NOT NULL,
    presenter_did TEXT DEFAULT NULL,
    status VARCHAR(16) NOT NULL DEFAULT 'UNPRESENTED',
    waltid_status VARCHAR(32) DEFAULT NULL,
    result VARCHAR(16) DEFAULT NULL,
    result_reason VARCHAR(32) DEFAULT NULL,
    expires_at BIGINT NOT NULL,
    last_checked_at TIMESTAMP WITH TIME ZONE DEFAULT NULL,
    last_successful_checked_at TIMESTAMP WITH TIME ZONE DEFAULT NULL,
    processing_since TIMESTAMP WITH TIME ZONE DEFAULT NULL,
    error_count INTEGER NOT NULL DEFAULT 0,
    finished_at TIMESTAMP WITH TIME ZONE DEFAULT NULL,
    polling_token UUID DEFAULT NULL,
    polling_locked_until TIMESTAMP WITH TIME ZONE DEFAULT NULL,
    create_date TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT CURRENT_TIMESTAMP,
    update_date TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT CURRENT_TIMESTAMP,
    PRIMARY KEY (session_id)
);

CREATE INDEX idx_prs_polling
    ON presentation_request_status (status, last_checked_at)
    WHERE status IN ('UNPRESENTED', 'PRESENTING');

CREATE INDEX idx_prs_request
    ON presentation_request_status (flow, request_id);

CREATE INDEX idx_prs_group
    ON presentation_request_status (group_id, create_date DESC);


CREATE TABLE vp (
    session_id VARCHAR(128) NOT NULL,
    group_id VARCHAR(128) NOT NULL,
    state VARCHAR(128) DEFAULT NULL,
    vp_token TEXT DEFAULT NULL,
    verify_result TEXT NOT NULL,
    user_id VARCHAR(128) DEFAULT NULL,
    create_date TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP,
    update_date TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP,
    PRIMARY KEY (session_id)
);


// Presentation Request状態
const PRESENTATION_REQUEST_STATUS = Object.freeze({
  UNPRESENTED: 'UNPRESENTED',
  PRESENTING: 'PRESENTING',
  PRESENTED: 'PRESENTED',
  EXPIRED: 'EXPIRED',
  LOST: 'LOST'
})

// Presentation Request検証結果
const PRESENTATION_REQUEST_RESULT = Object.freeze({
  SUCCESS: 'SUCCESS',
  FAILURE: 'FAILURE'
})

// Presentation Request検証結果理由
const PRESENTATION_REQUEST_RESULT_REASON = Object.freeze({
  VP_COUNT_EXCEEDED: 'VP_COUNT_EXCEEDED',
  LEGACY_VCT_INTEGRITY: 'LEGACY_VCT_INTEGRITY',
  POLICY_FAILED: 'POLICY_FAILED',
  PROCESSING_TIMEOUT: 'PROCESSING_TIMEOUT',
  SESSION_NOT_FOUND: 'SESSION_NOT_FOUND'
})

// walt.id Verifier2 Verification Session状態
const VERIFICATION_SESSION_STATUS = Object.freeze({
  ACTIVE: 'ACTIVE',
  UNUSED: 'UNUSED',
  IN_USE: 'IN_USE',
  VALIDATING_RECEIVED_REQUEST: 'VALIDATING_RECEIVED_REQUEST',
  PROCESSING_FLOW: 'PROCESSING_FLOW',
  SUCCESSFUL: 'SUCCESSFUL',
  FAILED: 'FAILED',
  EXPIRED: 'EXPIRED'
})

PRESENTATION_REQUEST_STATUS,
PRESENTATION_REQUEST_RESULT,
PRESENTATION_REQUEST_RESULT_REASON,
VERIFICATION_SESSION_STATUS
