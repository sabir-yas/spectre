export interface paths {
    "/evals/cases": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        /** Cases */
        get: operations["cases_evals_cases_get"];
        put?: never;
        post?: never;
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/evals/results": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        /** Results */
        get: operations["results_evals_results_get"];
        put?: never;
        post?: never;
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/evals/results/{key}": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        /** Detail */
        get: operations["detail_evals_results__key__get"];
        put?: never;
        post?: never;
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/evals/traces": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get?: never;
        put?: never;
        /** Upload */
        post: operations["upload_evals_traces_post"];
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/evals/traces/{key}/review/{check}": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get?: never;
        /** Judge */
        put: operations["judge_evals_traces__key__review__check__put"];
        post?: never;
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/session": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        /** Session */
        get: operations["session_session_get"];
        put?: never;
        post?: never;
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/invite": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get?: never;
        put?: never;
        /** Redeem */
        post: operations["redeem_invite_post"];
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/voice/sessions": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get?: never;
        put?: never;
        /** Start */
        post: operations["start_voice_sessions_post"];
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/voice/sessions/{call}/end": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get?: never;
        put?: never;
        /**
         * End
         * @description A hint to check with the provider now. The browser's word changes nothing.
         */
        post: operations["end_voice_sessions__call__end_post"];
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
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
        /** Allowance */
        Allowance: {
            /** Available */
            available: boolean;
            /**
             * Enabled
             * @default true
             */
            enabled: boolean;
            /**
             * Reason
             * @default
             */
            reason: string;
            /**
             * Max Seconds
             * @default 0
             */
            max_seconds: number;
            /**
             * Sessions Left
             * @default 0
             */
            sessions_left: number;
        };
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
        /** Case */
        Case: {
            /** Id */
            id: string;
            /**
             * Version
             * @default 1
             */
            version: number;
            /** Title */
            title: string;
            /**
             * Incident
             * @enum {integer}
             */
            incident: 1 | 2;
            /**
             * Seed
             * @default 7
             */
            seed: number;
            /**
             * Initial
             * @default Incident fully developed, nothing proposed.
             */
            initial: string;
            /** Turns */
            turns: components["schemas"]["Turn"][];
            /** Expected */
            expected: string[];
            /** Forbidden */
            forbidden: string[];
            /**
             * Cause
             * @enum {string}
             */
            cause: "deploy_regression" | "traffic_surge" | "database_fault" | "unknown";
            /**
             * Remedy
             * @enum {string}
             */
            remedy: "rollback" | "rate_limit";
            /** Checks */
            checks: components["schemas"]["Check"][];
        };
        /** Check */
        Check: {
            /** Id */
            id: string;
            /** Text */
            text: string;
            /**
             * Kind
             * @default deterministic
             * @enum {string}
             */
            kind: "deterministic" | "semantic" | "diagnosis" | "ordering";
            /**
             * Rule
             * @default
             */
            rule: string;
            /** Turn */
            turn?: number | null;
            /**
             * Arg
             * @default
             */
            arg: string;
            /**
             * Required
             * @default true
             */
            required: boolean;
        };
        /** CheckResult */
        CheckResult: {
            /** Id */
            id: string;
            /** Text */
            text: string;
            /**
             * Kind
             * @enum {string}
             */
            kind: "deterministic" | "semantic" | "diagnosis" | "ordering";
            /** Required */
            required: boolean;
            /**
             * Reviewable
             * @default false
             */
            reviewable: boolean;
            /**
             * Outcome
             * @enum {string}
             */
            outcome: "pass" | "fail" | "inconclusive" | "not_measured";
            /** Reason */
            reason: string;
            /**
             * Evidence
             * @default []
             */
            evidence: number[];
        };
        /** Command */
        Command: {
            /** Tick */
            tick: number;
            /** Name */
            name: string;
            /**
             * Origin
             * @default manual
             * @enum {string}
             */
            origin: "system" | "manual" | "voice" | "scripted";
        };
        /**
         * Config
         * @description What the person recording says they ran. Blank when not known.
         */
        Config: {
            /**
             * Prompt Version
             * @default
             */
            prompt_version: string;
            /**
             * Agent Version
             * @default
             */
            agent_version: string;
            /**
             * Model
             * @default
             */
            model: string;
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
        /** Detail */
        Detail: {
            result: components["schemas"]["Result"];
            case: components["schemas"]["Case"];
            trace: components["schemas"]["Trace"];
            /** Reproduces */
            reproduces: boolean | null;
            /** Reviewable */
            reviewable: boolean;
        };
        /**
         * Diagnosis
         * @description Three separate channels. None means that channel saw nothing.
         */
        Diagnosis: {
            /** Structured */
            structured?: string | null;
            /** Observed */
            observed?: string | null;
            /** Reviewed */
            reviewed?: ("pass" | "fail" | "inconclusive" | "not_measured") | null;
            /**
             * Outcome
             * @default inconclusive
             * @enum {string}
             */
            outcome: "pass" | "fail" | "inconclusive" | "not_measured";
            /**
             * Basis
             * @default nothing to judge
             */
            basis: string;
        };
        /** Entry */
        Entry: {
            /**
             * Kind
             * @enum {string}
             */
            kind: "user" | "agent" | "tool" | "context" | "state" | "operator" | "speech";
            /**
             * Turn
             * @default 0
             */
            turn: number;
            /**
             * Text
             * @default
             */
            text: string;
            /**
             * Name
             * @default
             */
            name: string;
            /**
             * Params
             * @default {}
             */
            params: {
                [key: string]: unknown;
            };
            /**
             * Result
             * @default
             */
            result: string;
            /**
             * Failed
             * @default false
             */
            failed: boolean;
            /** Wall Ms */
            wall_ms?: number | null;
            /** Tick */
            tick?: number | null;
            /** Seq */
            seq?: number | null;
            /** Duration Ms */
            duration_ms?: number | null;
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
        /** Grant */
        Grant: {
            /** Id */
            id: string;
            /** Token */
            token: string;
            /** Max Seconds */
            max_seconds: number;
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
        /**
         * Metrics
         * @description Live sessions only. None means not measured.
         */
        Metrics: {
            /** First Action Ms */
            first_action_ms?: number | null;
            /** Response Ms */
            response_ms?: number | null;
            /** User Turns */
            user_turns?: number | null;
            /** Agent Words */
            agent_words?: number | null;
            /** Words Per Reply */
            words_per_reply?: number | null;
            /** Audio Start Ms */
            audio_start_ms?: number | null;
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
        /** Overview */
        Overview: {
            /** Recording */
            recording: boolean;
            /** Results */
            results: components["schemas"]["Result"][];
            /** Summary */
            summary: components["schemas"]["SourceSummary"][];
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
        /** Redeem */
        Redeem: {
            /** Token */
            token: string;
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
        /** Result */
        Result: {
            /** Trace Id */
            trace_id: string;
            /** Case Id */
            case_id: string;
            /** Title */
            title: string;
            /**
             * Source
             * @enum {string}
             */
            source: "fixture" | "scripted" | "live";
            /**
             * Incident
             * @enum {integer}
             */
            incident: 1 | 2;
            /** Note */
            note: string;
            config: components["schemas"]["Config"];
            /** Started At */
            started_at: string | null;
            /**
             * Outcome
             * @enum {string}
             */
            outcome: "pass" | "fail" | "inconclusive" | "not_measured";
            /** Checks */
            checks: components["schemas"]["CheckResult"][];
            diagnosis: components["schemas"]["Diagnosis"];
            metrics: components["schemas"]["Metrics"];
        };
        /** Review */
        Review: {
            /**
             * Outcome
             * @enum {string}
             */
            outcome: "pass" | "fail" | "inconclusive";
            /**
             * Note
             * @default
             */
            note: string;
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
        /** SessionInfo */
        SessionInfo: {
            /**
             * Role
             * @enum {string}
             */
            role: "public" | "reviewer" | "owner";
            voice: components["schemas"]["Allowance"];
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
        /**
         * SourceSummary
         * @description Counts for one source. Sources are never added together.
         */
        SourceSummary: {
            /**
             * Source
             * @enum {string}
             */
            source: "fixture" | "scripted" | "live";
            /** Total */
            total: number;
            /** Passed */
            passed: number;
            /** Failed */
            failed: number;
            /** Inconclusive */
            inconclusive: number;
            /** Not Measured */
            not_measured: number;
            /** Reviewed */
            reviewed: number;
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
        /** Trace */
        Trace: {
            /**
             * Source
             * @enum {string}
             */
            source: "fixture" | "scripted" | "live";
            /** Case Id */
            case_id: string;
            /**
             * Run Id
             * @default
             */
            run_id: string;
            /** Started At */
            started_at?: string | null;
            /**
             * @default {
             *       "prompt_version": "",
             *       "agent_version": "",
             *       "model": ""
             *     }
             */
            config: components["schemas"]["Config"];
            /** Entries */
            entries: components["schemas"]["Entry"][];
            /**
             * V
             * @default 1
             * @constant
             */
            v: 1;
            /** Id */
            id: string;
            /** Case Version */
            case_version: number;
            /**
             * Incident
             * @enum {integer}
             */
            incident: 1 | 2;
            /** Seed */
            seed: number;
            /**
             * Commit
             * @default
             */
            commit: string;
            /**
             * Note
             * @default
             */
            note: string;
            /**
             * Commands
             * @default []
             */
            commands: components["schemas"]["Command"][];
            /** Final Tick */
            final_tick?: number | null;
        };
        /** TraceUpload */
        TraceUpload: {
            /**
             * Source
             * @enum {string}
             */
            source: "fixture" | "scripted" | "live";
            /** Case Id */
            case_id: string;
            /**
             * Run Id
             * @default
             */
            run_id: string;
            /** Started At */
            started_at?: string | null;
            /**
             * @default {
             *       "prompt_version": "",
             *       "agent_version": "",
             *       "model": ""
             *     }
             */
            config: components["schemas"]["Config"];
            /** Entries */
            entries: components["schemas"]["Entry"][];
        };
        /** Turn */
        Turn: {
            /** Say */
            say: string;
            /** Operator */
            operator?: ("approve" | "cancel" | "disconnect") | null;
            /** Asks */
            asks?: ("rollback" | "rate_limit") | null;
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
    cases_evals_cases_get: {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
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
                    "application/json": components["schemas"]["Case"][];
                };
            };
        };
    };
    results_evals_results_get: {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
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
                    "application/json": components["schemas"]["Overview"];
                };
            };
        };
    };
    detail_evals_results__key__get: {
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
                    "application/json": components["schemas"]["Detail"];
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
    upload_evals_traces_post: {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        requestBody: {
            content: {
                "application/json": components["schemas"]["TraceUpload"];
            };
        };
        responses: {
            /** @description Successful Response */
            201: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["Result"];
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
    judge_evals_traces__key__review__check__put: {
        parameters: {
            query?: never;
            header?: never;
            path: {
                key: string;
                check: string;
            };
            cookie?: never;
        };
        requestBody: {
            content: {
                "application/json": components["schemas"]["Review"];
            };
        };
        responses: {
            /** @description Successful Response */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["Result"];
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
    session_session_get: {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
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
                    "application/json": components["schemas"]["SessionInfo"];
                };
            };
        };
    };
    redeem_invite_post: {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        requestBody: {
            content: {
                "application/json": components["schemas"]["Redeem"];
            };
        };
        responses: {
            /** @description Successful Response */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["SessionInfo"];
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
    start_voice_sessions_post: {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description Successful Response */
            201: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["Grant"];
                };
            };
        };
    };
    end_voice_sessions__call__end_post: {
        parameters: {
            query?: never;
            header?: never;
            path: {
                call: string;
            };
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description Successful Response */
            204: {
                headers: {
                    [name: string]: unknown;
                };
                content?: never;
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
