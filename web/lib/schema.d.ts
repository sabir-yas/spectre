export interface paths {
    "/runs": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get?: never;
        put?: never;
        /** Create */
        post: operations["create_runs_post"];
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/runs/{key}": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        /** Read */
        get: operations["read_runs__key__get"];
        put?: never;
        post?: never;
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/runs/{key}/propose": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get?: never;
        put?: never;
        /** Propose */
        post: operations["propose_runs__key__propose_post"];
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/runs/{key}/approve": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get?: never;
        put?: never;
        /** Approve */
        post: operations["approve_runs__key__approve_post"];
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/runs/{key}/cancel": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get?: never;
        put?: never;
        /** Cancel */
        post: operations["cancel_runs__key__cancel_post"];
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/runs/{key}/pause": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get?: never;
        put?: never;
        /** Pause */
        post: operations["pause_runs__key__pause_post"];
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/runs/{key}/resume": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get?: never;
        put?: never;
        /** Resume */
        post: operations["resume_runs__key__resume_post"];
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/runs/{key}/events": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        /**
         * Events
         * @description One-off version of the stream.
         */
        get: operations["events_runs__key__events_get"];
        put?: never;
        post?: never;
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
}
export type webhooks = Record<string, never>;
export interface components {
    schemas: {
        /**
         * Baseline
         * @description Normal traffic, kept because metric history rolls off.
         */
        Baseline: {
            /** Gateway Rps */
            gateway_rps: number;
            /** Db Load Pct */
            db_load_pct: number;
        };
        /** Decision */
        Decision: {
            /**
             * Origin
             * @default manual
             * @enum {string}
             */
            origin: "manual" | "voice" | "scripted";
            /** Proposal Id */
            proposal_id: string;
        };
        /** EventsMessage */
        EventsMessage: {
            /** Sent At */
            sent_at?: number;
            /**
             * @description discriminator enum property added by openapi-typescript
             * @enum {string}
             */
            kind: "events";
            /** Events */
            events: (components["schemas"]["MetricsEvent"] | components["schemas"]["LogEvent"] | components["schemas"]["TimelineEvent"] | components["schemas"]["RunEvent"])[];
        };
        /** HTTPValidationError */
        HTTPValidationError: {
            /** Detail */
            detail?: components["schemas"]["ValidationError"][];
        };
        /** HeartbeatMessage */
        HeartbeatMessage: {
            /** Sent At */
            sent_at?: number;
            /**
             * @description discriminator enum property added by openapi-typescript
             * @enum {string}
             */
            kind: "heartbeat";
            /** Run Id */
            run_id: string;
            /** Seq */
            seq: number;
        };
        /** LogEvent */
        LogEvent: {
            /**
             * V
             * @default 2
             * @constant
             */
            v: 2;
            /** Run Id */
            run_id: string;
            /** Seq */
            seq: number;
            /** Tick */
            tick: number;
            /**
             * Source
             * @enum {string}
             */
            source: "api-gateway" | "checkout" | "payments" | "database" | "operator" | "simulator";
            /**
             * Origin
             * @default system
             * @enum {string}
             */
            origin: "system" | "manual" | "voice" | "scripted";
            /**
             * @description discriminator enum property added by openapi-typescript
             * @enum {string}
             */
            type: "log.appended";
            payload: components["schemas"]["LogLine"];
        };
        /** LogLine */
        LogLine: {
            /** Tick */
            tick: number;
            /**
             * Service
             * @enum {string}
             */
            service: "api-gateway" | "checkout" | "payments" | "database";
            /**
             * Level
             * @enum {string}
             */
            level: "info" | "warn" | "error";
            /** Message */
            message: string;
        };
        /** MetricsEvent */
        MetricsEvent: {
            /**
             * V
             * @default 2
             * @constant
             */
            v: 2;
            /** Run Id */
            run_id: string;
            /** Seq */
            seq: number;
            /** Tick */
            tick: number;
            /**
             * Source
             * @enum {string}
             */
            source: "api-gateway" | "checkout" | "payments" | "database" | "operator" | "simulator";
            /**
             * Origin
             * @default system
             * @enum {string}
             */
            origin: "system" | "manual" | "voice" | "scripted";
            /**
             * @description discriminator enum property added by openapi-typescript
             * @enum {string}
             */
            type: "metrics.sampled";
            payload: components["schemas"]["Sample"];
        };
        /** NewRun */
        NewRun: {
            /**
             * Incident
             * @default 1
             * @enum {integer}
             */
            incident: 1 | 2;
        };
        /** Proposal */
        Proposal: {
            /**
             * Origin
             * @default manual
             * @enum {string}
             */
            origin: "manual" | "voice" | "scripted";
            /**
             * Action
             * @default rollback
             * @enum {string}
             */
            action: "rollback" | "rate_limit";
        };
        /** Reading */
        Reading: {
            /** Error Pct */
            error_pct: number;
            /** P95 Ms */
            p95_ms: number;
            /** Pool Size */
            pool_size: number;
        };
        /**
         * Report
         * @description Set once, at recovery. Metric history rolls off, so this cannot be derived later.
         */
        Report: {
            before: components["schemas"]["Reading"];
            worst: components["schemas"]["Reading"];
            /** Failed Requests */
            failed_requests: number;
            /** Recovered Tick */
            recovered_tick: number;
            /**
             * Rejected Requests
             * @default 0
             */
            rejected_requests: number;
        };
        /** Run */
        Run: {
            /** Revision */
            revision: number;
            /**
             * Phase
             * @enum {string}
             */
            phase: "degraded" | "pending" | "recovering" | "recovered" | "mitigated";
            /**
             * Health
             * @enum {string}
             */
            health: "healthy" | "degraded" | "critical" | "recovering" | "recovered" | "mitigated";
            /** Proposal Id */
            proposal_id: string | null;
            /** Version */
            version: string;
            /** Paused */
            paused: boolean;
            report?: components["schemas"]["Report"] | null;
            /** Action */
            action?: ("rollback" | "rate_limit") | null;
            /** Id */
            id: string;
            /** Seq */
            seq: number;
            /** Tick */
            tick: number;
            /** Errors */
            errors: number;
            /** Speed */
            speed: number;
            /** Events */
            events: components["schemas"]["TimelineEntry"][];
            /** Logs */
            logs: components["schemas"]["LogLine"][];
            /** Diff */
            diff: string;
            /** History */
            history: components["schemas"]["Sample"][];
            /**
             * Incident
             * @default 1
             * @enum {integer}
             */
            incident: 1 | 2;
            baseline: components["schemas"]["Baseline"];
        };
        /** RunEvent */
        RunEvent: {
            /**
             * V
             * @default 2
             * @constant
             */
            v: 2;
            /** Run Id */
            run_id: string;
            /** Seq */
            seq: number;
            /** Tick */
            tick: number;
            /**
             * Source
             * @enum {string}
             */
            source: "api-gateway" | "checkout" | "payments" | "database" | "operator" | "simulator";
            /**
             * Origin
             * @default system
             * @enum {string}
             */
            origin: "system" | "manual" | "voice" | "scripted";
            /**
             * @description discriminator enum property added by openapi-typescript
             * @enum {string}
             */
            type: "run.changed";
            payload: components["schemas"]["RunFields"];
        };
        /**
         * RunFields
         * @description The scalar part of a run. A run.changed event carries all of it.
         */
        RunFields: {
            /** Revision */
            revision: number;
            /**
             * Phase
             * @enum {string}
             */
            phase: "degraded" | "pending" | "recovering" | "recovered" | "mitigated";
            /**
             * Health
             * @enum {string}
             */
            health: "healthy" | "degraded" | "critical" | "recovering" | "recovered" | "mitigated";
            /** Proposal Id */
            proposal_id: string | null;
            /** Version */
            version: string;
            /** Paused */
            paused: boolean;
            report?: components["schemas"]["Report"] | null;
            /** Action */
            action?: ("rollback" | "rate_limit") | null;
        };
        /** Sample */
        Sample: {
            /** Tick */
            tick: number;
            /** Pool Size */
            pool_size: number;
            /** Pool In Use */
            pool_in_use: number;
            /** Pool Waiting */
            pool_waiting: number;
            /** Services */
            services: {
                [key: string]: components["schemas"]["ServiceMetrics"];
            };
            /**
             * Rejected Pct
             * @default 0
             */
            rejected_pct: number;
            /**
             * Db Load Pct
             * @default 0
             */
            db_load_pct: number;
        };
        /** ServiceMetrics */
        ServiceMetrics: {
            /** Rps */
            rps: number;
            /** Error Pct */
            error_pct: number;
            /** P95 Ms */
            p95_ms: number;
            /**
             * Status
             * @enum {string}
             */
            status: "healthy" | "degraded" | "critical";
        };
        /** SnapshotMessage */
        SnapshotMessage: {
            /** Sent At */
            sent_at?: number;
            /**
             * @description discriminator enum property added by openapi-typescript
             * @enum {string}
             */
            kind: "snapshot";
            run: components["schemas"]["Run"];
        };
        /** TimelineEntry */
        TimelineEntry: {
            /** Tick */
            tick: number;
            /**
             * Kind
             * @enum {string}
             */
            kind: "deploy" | "alert" | "request" | "approve" | "cancel" | "recovered" | "mitigated" | "failed";
            /**
             * Origin
             * @enum {string}
             */
            origin: "system" | "manual" | "voice" | "scripted";
            /** Text */
            text: string;
        };
        /** TimelineEvent */
        TimelineEvent: {
            /**
             * V
             * @default 2
             * @constant
             */
            v: 2;
            /** Run Id */
            run_id: string;
            /** Seq */
            seq: number;
            /** Tick */
            tick: number;
            /**
             * Source
             * @enum {string}
             */
            source: "api-gateway" | "checkout" | "payments" | "database" | "operator" | "simulator";
            /**
             * Origin
             * @default system
             * @enum {string}
             */
            origin: "system" | "manual" | "voice" | "scripted";
            /**
             * @description discriminator enum property added by openapi-typescript
             * @enum {string}
             */
            type: "timeline.added";
            payload: components["schemas"]["TimelineEntry"];
        };
        /** ValidationError */
        ValidationError: {
            /** Location */
            loc: (string | number)[];
            /** Message */
            msg: string;
            /** Error Type */
            type: string;
            /** Input */
            input?: unknown;
            /** Context */
            ctx?: Record<string, never>;
        };
    };
    responses: never;
    parameters: never;
    requestBodies: never;
    headers: never;
    pathItems: never;
}
export type $defs = Record<string, never>;
export interface operations {
    create_runs_post: {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        requestBody?: {
            content: {
                "application/json": components["schemas"]["NewRun"] | null;
            };
        };
        responses: {
            /** @description Successful Response */
            201: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["Run"];
                };
            };
            /** @description Validation Error */
            422: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["HTTPValidationError"];
                };
            };
        };
    };
    read_runs__key__get: {
        parameters: {
            query?: never;
            header?: never;
            path: {
                key: string;
            };
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description Successful Response */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["Run"];
                };
            };
            /** @description Validation Error */
            422: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["HTTPValidationError"];
                };
            };
        };
    };
    propose_runs__key__propose_post: {
        parameters: {
            query?: never;
            header?: never;
            path: {
                key: string;
            };
            cookie?: never;
        };
        requestBody?: {
            content: {
                "application/json": components["schemas"]["Proposal"] | null;
            };
        };
        responses: {
            /** @description Successful Response */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["Run"];
                };
            };
            /** @description Validation Error */
            422: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["HTTPValidationError"];
                };
            };
        };
    };
    approve_runs__key__approve_post: {
        parameters: {
            query?: never;
            header?: never;
            path: {
                key: string;
            };
            cookie?: never;
        };
        requestBody: {
            content: {
                "application/json": components["schemas"]["Decision"];
            };
        };
        responses: {
            /** @description Successful Response */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["Run"];
                };
            };
            /** @description Validation Error */
            422: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["HTTPValidationError"];
                };
            };
        };
    };
    cancel_runs__key__cancel_post: {
        parameters: {
            query?: never;
            header?: never;
            path: {
                key: string;
            };
            cookie?: never;
        };
        requestBody: {
            content: {
                "application/json": components["schemas"]["Decision"];
            };
        };
        responses: {
            /** @description Successful Response */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["Run"];
                };
            };
            /** @description Validation Error */
            422: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["HTTPValidationError"];
                };
            };
        };
    };
    pause_runs__key__pause_post: {
        parameters: {
            query?: never;
            header?: never;
            path: {
                key: string;
            };
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description Successful Response */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["Run"];
                };
            };
            /** @description Validation Error */
            422: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["HTTPValidationError"];
                };
            };
        };
    };
    resume_runs__key__resume_post: {
        parameters: {
            query?: never;
            header?: never;
            path: {
                key: string;
            };
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description Successful Response */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["Run"];
                };
            };
            /** @description Validation Error */
            422: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["HTTPValidationError"];
                };
            };
        };
    };
    events_runs__key__events_get: {
        parameters: {
            query?: {
                after?: number;
            };
            header?: never;
            path: {
                key: string;
            };
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description Successful Response */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["SnapshotMessage"] | components["schemas"]["EventsMessage"] | components["schemas"]["HeartbeatMessage"];
                };
            };
            /** @description Validation Error */
            422: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["HTTPValidationError"];
                };
            };
        };
    };
}
