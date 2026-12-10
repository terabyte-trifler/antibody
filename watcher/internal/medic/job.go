// Package medic turns an antibody into an on-chain autopsy (SRS 8): it
// collects public chain evidence, asks an LLM for a strict-JSON analysis
// (or falls back to a rule-based template), renders capped Markdown with a
// separate "Verified on-chain facts" section, and calls AttachAutopsy.
package medic

// Job is what the watcher queues after a successful Publish (FR-W-20
// step 4, FR-M-01). Files live in <state_dir>/medic/queue/<antibodyID>.json.
type Job struct {
	AntibodyID   string            `json:"antibodyID"`
	Victim       string            `json:"victim"`
	Code         string            `json:"code"`
	RuleID       string            `json:"ruleID"`
	Detail       string            `json:"detail"`
	Signer       string            `json:"signer"`
	CallerPath   string            `json:"callerPath"`
	SourceHash   string            `json:"sourceHash"`
	AttackTx     string            `json:"attackTx"`
	AttackHeight int64             `json:"attackHeight"`
	Lab          bool              `json:"lab"`
	RunFiles     map[string]string `json:"runFiles,omitempty"` // MsgRun package (FR-M-03)
	QueuedAt     string            `json:"queuedAt"`
}

// IsRun reports whether the attack came from a MsgRun script.
func (j Job) IsRun() bool { return len(j.RunFiles) > 0 }
