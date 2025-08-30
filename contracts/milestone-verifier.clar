;; milestone-verifier.clar
;; Core contract for verifying milestones in rewilding projects.
;; Manages milestone definitions, manager submissions, oracle data, and consensus-based verification.

;; Constants
(define-constant ERR-NOT-AUTHORIZED u100)
(define-constant ERR-INVALID-MILESTONE u101)
(define-constant ERR-ALREADY-VERIFIED u102)
(define-constant ERR-INSUFFICIENT-ORACLES u103)
(define-constant ERR-CONSENSUS-NOT-REACHED u104)
(define-constant ERR-INVALID-METRIC u105)
(define-constant ERR-INVALID-EXPIRY u106)
(define-constant ERR-PAUSED u107)
(define-constant ERR-INVALID-THRESHOLD u108)
(define-constant ERR-INVALID-INPUT u109)
(define-constant MAX-METADATA-LEN u500)
(define-constant MIN-ORACLE-CONSENSUS u51)
(define-constant MAX-UINT u4294967295)

;; Data Variables
(define-data-var contract-owner principal tx-sender)
(define-data-var paused bool false)
(define-data-var oracle-consensus-threshold uint MIN-ORACLE-CONSENSUS)

;; Data Maps
(define-map milestones
  { project-id: uint, milestone-id: uint }
  {
    description: (string-utf8 100),
    required-metrics: (list 5 { metric-type: (string-ascii 30), target-value: uint }),
    deadline: uint,
    verified: bool,
    metadata: (string-utf8 500)
  }
)

(define-map manager-submissions
  { project-id: uint, milestone-id: uint }
  (list 5 { metric-type: (string-ascii 30), submitted-value: uint, evidence-hash: (buff 32) })
)

(define-map oracle-submissions
  { project-id: uint, milestone-id: uint, oracle: principal }
  (list 5 { metric-type: (string-ascii 30), observed-value: uint })
)

(define-map oracle-counts
  { project-id: uint, milestone-id: uint }
  { total-oracles: uint, submitted: uint }
)

(define-map authorized-oracles principal bool)

;; Read-only Functions
(define-read-only (get-milestone-details (project-id uint) (milestone-id uint))
  (map-get? milestones { project-id: project-id, milestone-id: milestone-id })
)

(define-read-only (get-manager-submission (project-id uint) (milestone-id uint))
  (map-get? manager-submissions { project-id: project-id, milestone-id: milestone-id })
)

(define-read-only (get-oracle-submission (project-id uint) (milestone-id uint) (oracle principal))
  (map-get? oracle-submissions { project-id: project-id, milestone-id: milestone-id, oracle: oracle })
)

(define-read-only (get-oracle-count (project-id uint) (milestone-id uint))
  (default-to { total-oracles: u0, submitted: u0 }
    (map-get? oracle-counts { project-id: project-id, milestone-id: milestone-id }))
)

(define-read-only (is-paused)
  (var-get paused)
)

(define-read-only (is-authorized-oracle (oracle principal))
  (default-to false (map-get? authorized-oracles oracle))
)

;; Private Functions
(define-private (calculate-consensus (project-id uint) (milestone-id uint) (metric-type (string-ascii 30)))
  (let
    (
      (oracles (list
        (var-get contract-owner)
        0x021a77a3784eb7a7d7f4a56e8d7c2cc9a7e06b6c6f3301ae53f3e3c6e7e7c1c1a2
        0x03b4c7b4c7e4d7a7d7f4a56e8d7c2cc9a7e06b6c6f3301ae53f3e3c6e7e7c1c1a2
      ))
      (oracle-data (filter is-some (map (lambda (oracle) (get-oracle-submission project-id milestone-id oracle)) oracles)))
      (values (map (lambda (data) (get observed-value (unwrap-panic data))) oracle-data))
      (total-values (len values))
    )
    (if (> total-values u0)
      (/ (fold + values u0) total-values)
      u0
    )
  )
)

(define-private (validate-metric-against-target (submitted uint) (target uint) (tolerance uint))
  (>= submitted (- target (* target tolerance / u100)))
)

(define-private (validate-inputs (project-id uint) (milestone-id uint) (description (string-utf8 100)) (metadata (string-utf8 500)))
  (and
    (<= project-id MAX-UINT)
    (<= milestone-id MAX-UINT)
    (<= (len description) u100)
    (<= (len metadata) MAX-METADATA-LEN)
  )
)

;; Public Functions
(define-public (set-paused (new-paused bool))
  (begin
    (asserts! (is-eq tx-sender (var-get contract-owner)) (err ERR-NOT-AUTHORIZED))
    (var-set paused new-paused)
    (ok true)
  )
)

(define-public (add-authorized-oracle (oracle principal))
  (begin
    (asserts! (is-eq tx-sender (var-get contract-owner)) (err ERR-NOT-AUTHORIZED))
    (asserts! (not (is-authorized-oracle oracle)) (err ERR-ALREADY-VERIFIED))
    (map-set authorized-oracles oracle true)
    (ok true)
  )
)

(define-public (define-milestone
  (project-id uint)
  (milestone-id uint)
  (description (string-utf8 100))
  (required-metrics (list 5 { metric-type: (string-ascii 30), target-value: uint }))
  (deadline uint)
  (metadata (string-utf8 500)))
  (begin
    (asserts! (not (var-get paused)) (err ERR-PAUSED))
    (asserts! (validate-inputs project-id milestone-id description metadata) (err ERR-INVALID-INPUT))
    (asserts! (> deadline block-height) (err ERR-INVALID-EXPIRY))
    (asserts! (is-none (get-milestone-details project-id milestone-id)) (err ERR-INVALID-MILESTONE))
    (map-set milestones
      { project-id: project-id, milestone-id: milestone-id }
      {
        description: description,
        required-metrics: required-metrics,
        deadline: deadline,
        verified: false,
        metadata: metadata
      }
    )
    (map-set oracle-counts { project-id: project-id, milestone-id: milestone-id } { total-oracles: u0, submitted: u0 })
    (print { event: "milestone-defined", project-id: project-id, milestone-id: milestone-id })
    (ok true)
  )
)

(define-public (submit-manager-metrics
  (project-id uint)
  (milestone-id uint)
  (metrics (list 5 { metric-type: (string-ascii 30), submitted-value: uint, evidence-hash: (buff 32) })))
  (let
    (
      (milestone (unwrap! (get-milestone-details project-id milestone-id) (err ERR-INVALID-MILESTONE)))
    )
    (asserts! (not (var-get paused)) (err ERR-PAUSED))
    (asserts! (<= project-id MAX-UINT) (err ERR-INVALID-INPUT))
    (asserts! (<= milestone-id MAX-UINT) (err ERR-INVALID-INPUT))
    (asserts! (not (get verified milestone)) (err ERR-ALREADY-VERIFIED))
    (asserts! (<= block-height (get deadline milestone)) (err ERR-INVALID-EXPIRY))
    (map-set manager-submissions { project-id: project-id, milestone-id: milestone-id } metrics)
    (print { event: "manager-metrics-submitted", project-id: project-id, milestone-id: milestone-id })
    (ok true)
  )
)

(define-public (submit-oracle-data
  (project-id uint)
  (milestone-id uint)
  (metrics (list 5 { metric-type: (string-ascii 30), observed-value: uint })))
  (let
    (
      (milestone (unwrap! (get-milestone-details project-id milestone-id) (err ERR-INVALID-MILESTONE)))
      (counts (get-oracle-count project-id milestone-id))
    )
    (asserts! (not (var-get paused)) (err ERR-PAUSED))
    (asserts! (<= project-id MAX-UINT) (err ERR-INVALID-INPUT))
    (asserts! (<= milestone-id MAX-UINT) (err ERR-INVALID-INPUT))
    (asserts! (is-authorized-oracle tx-sender) (err ERR-NOT-AUTHORIZED))
    (asserts! (is-none (get-oracle-submission project-id milestone-id tx-sender)) (err ERR-ALREADY-VERIFIED))
    (asserts! (<= block-height (get deadline milestone)) (err ERR-INVALID-EXPIRY))
    (map-set oracle-submissions { project-id: project-id, milestone-id: milestone-id, oracle: tx-sender } metrics)
    (map-set oracle-counts { project-id: project-id, milestone-id: milestone-id }
      { total-oracles: (+ (get total-oracles counts) u1), submitted: (+ (get submitted counts) u1) })
    (print { event: "oracle-data-submitted", project-id: project-id, milestone-id: milestone-id, oracle: tx-sender })
    (ok true)
  )
)

(define-public (verify-milestone (project-id uint) (milestone-id uint) (tolerance uint))
  (let
    (
      (milestone (unwrap! (get-milestone-details project-id milestone-id) (err ERR-INVALID-MILESTONE)))
      (counts (get-oracle-count project-id milestone-id))
      (required (get required-metrics milestone))
      (consensus-reached (>= (* (get submitted counts) u100) (* (get total-oracles counts) (var-get oracle-consensus-threshold))))
    )
    (asserts! (not (var-get paused)) (err ERR-PAUSED))
    (asserts! (<= project-id MAX-UINT) (err ERR-INVALID-INPUT))
    (asserts! (<= milestone-id MAX-UINT) (err ERR-INVALID-INPUT))
    (asserts! (<= tolerance MAX-UINT) (err ERR-INVALID-INPUT))
    (asserts! (not (get verified milestone)) (err ERR-ALREADY-VERIFIED))
    (asserts! (> (get submitted counts) u0) (err ERR-INSUFFICIENT-ORACLES))
    (asserts! consensus-reached (err ERR-CONSENSUS-NOT-REACHED))
    (asserts! (<= tolerance u20) (err ERR-INVALID-THRESHOLD))
    (try! (fold check-metric required (ok { project-id: project-id, milestone-id: milestone-id, tolerance: tolerance })))
    (map-set milestones { project-id: project-id, milestone-id: milestone-id }
      (merge milestone { verified: true }))
    (print { event: "milestone-verified", project-id: project-id, milestone-id: milestone-id })
    (ok true)
  )
)

(define-private (check-metric (req { metric-type: (string-ascii 30), target-value: uint }) (acc (response { project-id: uint, milestone-id: uint, tolerance: uint } uint)))
  (let
    (
      (project-id (get project-id (unwrap! acc (err ERR-INVALID-METRIC))))
      (milestone-id (get milestone-id (unwrap! acc (err ERR-INVALID-METRIC))))
      (tolerance (get tolerance (unwrap! acc (err ERR-INVALID-METRIC))))
      (consensus-value (calculate-consensus project-id milestone-id (get metric-type req)))
    )
    (asserts! (> consensus-value u0) (err ERR-INVALID-METRIC))
    (asserts! (validate-metric-against-target consensus-value (get target-value req) tolerance) (err ERR-INVALID-METRIC))
    acc
  )
)