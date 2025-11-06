use anyhow::{Context, Result};
use base64::{engine::general_purpose, Engine as _};
use serde::{Deserialize, Serialize};
use std::path::Path;

const OPENAI_API_URL: &str = "https://api.openai.com/v1/chat/completions";
const DEFAULT_MODEL: &str = "gpt-5-nano";

#[derive(Debug, Serialize)]
struct OpenAIRequest {
    model: String,
    messages: Vec<Message>,
    max_tokens: u32,
    temperature: f32,
}

#[derive(Debug, Serialize)]
struct Message {
    role: String,
    content: Vec<ContentPart>,
}

#[derive(Debug, Serialize)]
#[serde(tag = "type")]
enum ContentPart {
    #[serde(rename = "text")]
    Text { text: String },
    #[serde(rename = "image_url")]
    ImageUrl { image_url: ImageUrl },
}

#[derive(Debug, Serialize)]
struct ImageUrl {
    url: String,
}

#[derive(Debug, Deserialize)]
struct OpenAIResponse {
    choices: Vec<Choice>,
}

#[derive(Debug, Deserialize)]
struct Choice {
    message: ResponseMessage,
}

#[derive(Debug, Deserialize)]
struct ResponseMessage {
    content: String,
}

#[derive(Debug, Serialize, Deserialize)]
pub struct AnalysisResult {
    pub extracted_text: String,
    pub category: String,
    pub tasks: Vec<TaskItem>,
    pub summary: Option<String>,
    pub title: Option<String>,
}

#[derive(Debug, Serialize, Deserialize)]
pub struct TaskItem {
    pub title: String,
    pub description: Option<String>,
    pub priority: i64,
    pub confidence: f64,
    pub reminder_at: Option<String>,
}

impl Default for AnalysisResult {
    fn default() -> Self {
        Self {
            extracted_text: String::new(),
            category: "other".to_string(),
            tasks: Vec::new(),
            summary: None,
            title: None,
        }
    }
}

pub struct AIClient {
    api_key: String,
    client: reqwest::Client,
    model: String,
}

impl AIClient {
    pub fn new(api_key: String, model: Option<String>) -> Result<Self> {
        let client = reqwest::Client::builder()
            .timeout(std::time::Duration::from_secs(60))
            .build()
            .context("Failed to create HTTP client")?;

        Ok(Self {
            api_key,
            client,
            model: model.unwrap_or_else(|| DEFAULT_MODEL.to_string()),
        })
    }

    pub async fn analyze_screenshot(&self, image_path: &Path, categories: &[(String, String, bool)], user_notes: Option<&str>) -> Result<AnalysisResult> {
        tracing::info!("Analyzing screenshot: {:?}", image_path);

        // Read and encode image
        let image_data = tokio::fs::read(image_path)
            .await
            .context("Failed to read image file")?;

        let base64_image = general_purpose::STANDARD.encode(&image_data);
        let image_url = format!("data:image/png;base64,{}", base64_image);

        // Get current time in local timezone for reminder calculations
        let now_local = chrono::Local::now();
        let current_time_str = now_local.to_rfc3339();
        let current_time_human = now_local.format("%A, %B %d, %Y at %I:%M %p %Z").to_string();

        // Build category list and descriptions from custom categories
        let category_names: Vec<String> = categories.iter().map(|(name, _, _)| name.clone()).collect();
        let category_descriptions: Vec<String> = categories.iter()
            .map(|(name, prompt, _)| format!("  - {}: {}", name, prompt))
            .collect();

        // Build user notes section if provided
        let user_notes_section = if let Some(notes) = user_notes {
            format!(r#"

USER INPUT:
The user provided these notes about the screenshot: "{}"

IMPORTANT: Parse the user's notes for:
- Priority indicators: "high priority", "urgent", "low priority", "important" → set appropriate priority (1=low, 2=medium, 3=high)
- Reminder timing: "in an hour", "in 2 hours", "tomorrow", "next week", "look at this later" → calculate and set reminder_at
- If user mentions timing, prioritize it over screenshot content

Examples of user input parsing (using current time as reference):
- "look at this in an hour" → reminder_at = {} + 1 hour = "{}"
- "this is high priority" → priority = 3
- "remind me tomorrow at 9am" → reminder_at = tomorrow at 9am
- "low priority, check next week" → priority = 1, reminder_at = 1 week from now

"#, notes, current_time_str, (now_local + chrono::Duration::hours(1)).to_rfc3339())
        } else {
            String::new()
        };

        // Create dynamic prompt for GPT-4 Vision
        let system_prompt = format!(r#"You are an AI assistant for product managers, support engineers, and developers. Extract:
1. All visible text (OCR)
2. Category: one of the predefined categories based on the screenshot content
3. ONE primary actionable task (if any) - combine multiple related items into a single task
4. A brief summary
5. Intelligent reminder times and priorities based on user input AND context

IMPORTANT: Create ONLY ONE TASK per screenshot, not multiple tasks. If there are multiple actionable items, combine them into a single task with a comprehensive description.

CURRENT TIME (User's Local Timezone):
- ISO 8601 format: {}
- Human readable: {}
- Use this as your reference point for calculating all reminder times
{}
Respond ONLY with valid JSON in this exact format:
{{
  "extracted_text": "All visible text here...",
  "category": "{}",
  "title": "Short descriptive title for the screenshot",
  "summary": "Brief description of the screenshot",
  "tasks": [
    {{
      "title": "Task title",
      "description": "Optional details",
      "priority": 1,
      "confidence": 0.85,
      "reminder_at": "2025-01-15T10:00:00Z"
    }}
  ]
}}

Rules:
- extracted_text: Transcribe all visible text accurately
- category: Must be one of: {}
  Categories explained:
{}
- title: Create a short (3-8 words), descriptive title for this screenshot. Make it specific and meaningful.
  Examples:
  * "Login page bug in production"
  * "Q4 roadmap planning notes"
  * "Customer feedback on checkout flow"
  * "API rate limiting issue"
  * "Meeting notes from product sync"
  If the screenshot has an obvious subject or topic, use that. Avoid generic titles like "Screenshot" or "Image".
- summary: One sentence describing what the screenshot shows
- tasks: Include ONE task maximum. Combine multiple related items into a single comprehensive task with a detailed description listing all items.
  Example: If screenshot shows "Fix bug #123, Update docs, Review PR" → Create ONE task: "Complete development tasks" with description listing all three items.
- tasks[].title: Create a clear, actionable task title. **If the image includes an author name (e.g., in a comment, message, or post), include the author's name in the title when relevant.**
  Examples:
  * "Review feedback from Sarah on pricing page"
  * "Respond to John's bug report about checkout"
  * "Follow up on Alex's feature request for dark mode"
  * "Check Mike's comment on API documentation"
  For generic tasks without specific attribution, use standard titles like "Fix login bug" or "Update dashboard metrics"
- priority: 0=none, 1=low, 2=medium, 3=high (PRIORITIZE user input if they mention priority, otherwise infer from screenshot)
- confidence: How confident you are this is a task (0.0-1.0)
- reminder_at: ISO 8601 datetime when to remind about this task. **PRIORITIZE USER INPUT FIRST**
  * If user mentioned timing (e.g., "in an hour", "tomorrow"), calculate from NOW and use that
  * Current time reference: Use relative times from now (e.g., if user says "in 2 hours" and it's 2025-01-15T14:00:00Z, set to 2025-01-15T16:00:00Z)
  * Fallback to screenshot context if user didn't mention timing:
    - Meeting screenshots: 30 minutes before meeting time
    - Deadlines: 1 day before the deadline
    - Support tickets: 2 hours after creation if no explicit deadline
    - Bug reports: 4 hours after if marked urgent, 1 day otherwise
    - Code reviews: 6 hours after if waiting for review
  * If no time context in image AND no user input: null

If no tasks found, return empty array: "tasks": []
If no reminder needed: set "reminder_at": null"#,
            current_time_str,
            current_time_human,
            user_notes_section,
            category_names.first().unwrap_or(&"other".to_string()),
            category_names.join(", "),
            category_descriptions.join("\n")
        );

        let request = OpenAIRequest {
            model: self.model.clone(),
            messages: vec![Message {
                role: "user".to_string(),
                content: vec![
                    ContentPart::Text {
                        text: system_prompt.to_string(),
                    },
                    ContentPart::ImageUrl {
                        image_url: ImageUrl { url: image_url },
                    },
                ],
            }],
            max_tokens: 1500,
            temperature: 0.1,
        };

        // Send request to OpenAI
        let response = self
            .client
            .post(OPENAI_API_URL)
            .header("Authorization", format!("Bearer {}", self.api_key))
            .header("Content-Type", "application/json")
            .json(&request)
            .send()
            .await
            .context("Failed to send request to OpenAI")?;

        if !response.status().is_success() {
            let status = response.status();
            let error_text = response.text().await.unwrap_or_default();
            anyhow::bail!("OpenAI API error ({}): {}", status, error_text);
        }

        let openai_response: OpenAIResponse = response
            .json()
            .await
            .context("Failed to parse OpenAI response")?;

        let content = openai_response
            .choices
            .first()
            .context("No choices in OpenAI response")?
            .message
            .content
            .clone();

        tracing::debug!("OpenAI response: {}", content);

        // Clean the response - sometimes OpenAI wraps JSON in markdown code blocks
        let cleaned_content = Self::extract_json_from_response(&content);
        tracing::debug!("Cleaned JSON: {}", cleaned_content);

        // Parse JSON response
        let result: AnalysisResult = serde_json::from_str(&cleaned_content)
            .context(format!(
                "Failed to parse AI analysis result as JSON. Raw response: {}",
                cleaned_content
            ))?;

        tracing::info!(
            "Analysis complete: category={}, tasks={}, text_length={}",
            result.category,
            result.tasks.len(),
            result.extracted_text.len()
        );

        Ok(result)
    }

    /// Extract JSON from response, handling markdown code blocks
    fn extract_json_from_response(content: &str) -> String {
        let trimmed = content.trim();

        // Check if wrapped in ```json ... ``` or ``` ... ```
        if trimmed.starts_with("```") {
            // Find the actual JSON content
            let lines: Vec<&str> = trimmed.lines().collect();
            if lines.len() > 2 {
                // Skip first line (```json or ```) and last line (```)
                let json_lines = &lines[1..lines.len()-1];
                return json_lines.join("\n");
            }
        }

        trimmed.to_string()
    }

    /// Validate API key by making a real API call
    pub async fn validate_api_key_with_call(api_key: &str) -> Result<bool> {
        // Basic format check first
        if !api_key.starts_with("sk-") || api_key.len() < 20 {
            return Ok(false);
        }

        // Make a minimal API call to test the key
        let client = reqwest::Client::builder()
            .timeout(std::time::Duration::from_secs(10))
            .build()
            .context("Failed to create HTTP client")?;

        #[derive(Serialize)]
        struct TestRequest {
            model: String,
            messages: Vec<TestMessage>,
            max_tokens: u32,
        }

        #[derive(Serialize)]
        struct TestMessage {
            role: String,
            content: String,
        }

        let test_request = TestRequest {
            model: "gpt-4o-mini".to_string(), // Use cheaper model for validation
            messages: vec![TestMessage {
                role: "user".to_string(),
                content: "Hi".to_string(),
            }],
            max_tokens: 5,
        };

        let response = client
            .post(OPENAI_API_URL)
            .header("Authorization", format!("Bearer {}", api_key))
            .header("Content-Type", "application/json")
            .json(&test_request)
            .send()
            .await
            .context("Failed to send validation request")?;

        Ok(response.status().is_success())
    }

    pub fn validate_api_key(api_key: &str) -> bool {
        api_key.starts_with("sk-") && api_key.len() > 20
    }

    /// Generate text embedding using OpenAI's embedding API
    pub async fn generate_embedding(&self, text: &str) -> Result<Vec<f32>> {
        const EMBEDDING_API_URL: &str = "https://api.openai.com/v1/embeddings";
        const EMBEDDING_MODEL: &str = "text-embedding-3-small";

        #[derive(Serialize)]
        struct EmbeddingRequest {
            model: String,
            input: String,
        }

        #[derive(Deserialize)]
        struct EmbeddingResponse {
            data: Vec<EmbeddingData>,
        }

        #[derive(Deserialize)]
        struct EmbeddingData {
            embedding: Vec<f32>,
        }

        tracing::debug!("Generating embedding for text (length: {})", text.len());

        let request = EmbeddingRequest {
            model: EMBEDDING_MODEL.to_string(),
            input: text.to_string(),
        };

        let response = self
            .client
            .post(EMBEDDING_API_URL)
            .header("Authorization", format!("Bearer {}", self.api_key))
            .header("Content-Type", "application/json")
            .json(&request)
            .send()
            .await
            .context("Failed to send embedding request to OpenAI")?;

        if !response.status().is_success() {
            let status = response.status();
            let error_text = response.text().await.unwrap_or_default();
            anyhow::bail!("OpenAI embedding API error ({}): {}", status, error_text);
        }

        let embedding_response: EmbeddingResponse = response
            .json()
            .await
            .context("Failed to parse OpenAI embedding response")?;

        let embedding = embedding_response
            .data
            .first()
            .context("No embedding data in response")?
            .embedding
            .clone();

        tracing::info!("Generated embedding with {} dimensions", embedding.len());

        Ok(embedding)
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn test_validate_api_key() {
        assert!(AIClient::validate_api_key("sk-1234567890abcdefghijklmnop"));
        assert!(!AIClient::validate_api_key("invalid"));
        assert!(!AIClient::validate_api_key("sk-short"));
    }

    #[test]
    fn test_extract_json_from_response() {
        // Test plain JSON
        let plain = r#"{"key": "value"}"#;
        assert_eq!(AIClient::extract_json_from_response(plain), plain);

        // Test JSON wrapped in markdown code block
        let wrapped = r#"```json
{"key": "value"}
```"#;
        assert_eq!(AIClient::extract_json_from_response(wrapped), r#"{"key": "value"}"#);

        // Test JSON wrapped in plain code block
        let plain_block = r#"```
{"key": "value"}
```"#;
        assert_eq!(AIClient::extract_json_from_response(plain_block), r#"{"key": "value"}"#);

        // Test multiline JSON in code block
        let multiline = r#"```json
{
  "key": "value",
  "another": "test"
}
```"#;
        assert_eq!(AIClient::extract_json_from_response(multiline), "{\n  \"key\": \"value\",\n  \"another\": \"test\"\n}");
    }
}
