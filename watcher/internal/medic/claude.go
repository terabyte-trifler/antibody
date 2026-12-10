package medic

import (
	"context"
	"fmt"
	"strings"
	"time"

	"github.com/anthropics/anthropic-sdk-go/v2"
	"github.com/anthropics/anthropic-sdk-go/v2/option"
)

// Claude analyzes with the Messages API and structured outputs. Credentials
// come from the SDK's usual chain (ANTHROPIC_API_KEY, ant auth profile);
// only public chain data is sent (FR-M-13).
type Claude struct {
	client anthropic.Client
	model  string
	effort anthropic.BetaOutputConfigEffort
}

// NewClaude makes an analyzer. opts are extra SDK options (tests pass a
// base URL).
func NewClaude(model, effort string, timeout time.Duration, opts ...option.RequestOption) *Claude {
	base := []option.RequestOption{option.WithRequestTimeout(timeout), option.WithMaxRetries(1)}
	if effort == "" {
		effort = "medium"
	}
	return &Claude{client: anthropic.NewClient(append(base, opts...)...), model: model,
		effort: anthropic.BetaOutputConfigEffort(effort)}
}

// Analyze sends one request. The server-side fallback beta lets a
// classifier refusal be re-served by a fallback model inside the call;
// the model that answered is returned so the report names it (FR-M-14).
func (c *Claude) Analyze(ctx context.Context, ev Evidence, retryNote string) (string, string, error) {
	msg, err := c.client.Beta.Messages.New(ctx, anthropic.BetaMessageNewParams{
		Model:     anthropic.Model(c.model),
		MaxTokens: 16000,
		Betas:     []anthropic.AnthropicBeta{anthropic.AnthropicBetaServerSideFallback2026_07_01},
		Fallbacks: anthropic.BetaFallbacksParamOfDefault(),
		System:    []anthropic.BetaTextBlockParam{{Text: SystemPrompt}},
		Messages: []anthropic.BetaMessageParam{
			anthropic.NewBetaUserMessage(anthropic.NewBetaTextBlock(UserPrompt(ev, retryNote))),
		},
		OutputConfig: anthropic.BetaOutputConfigParam{
			Effort: c.effort,
			Format: anthropic.BetaJSONOutputFormatParam{Schema: Schema()},
		},
	})
	if err != nil {
		return "", "", fmt.Errorf("claude: %w", err)
	}
	model := string(msg.Model)
	if model == "" {
		model = c.model
	}
	switch msg.StopReason {
	case anthropic.BetaStopReasonRefusal:
		return "", model, ErrRefused
	case anthropic.BetaStopReasonMaxTokens:
		return "", model, fmt.Errorf("claude: output hit max_tokens")
	}
	var text strings.Builder
	for _, block := range msg.Content {
		if t, ok := block.AsAny().(anthropic.BetaTextBlock); ok {
			text.WriteString(t.Text)
		}
	}
	return text.String(), model, nil
}
