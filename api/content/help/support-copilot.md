# Support Copilot

<!-- id: p1, doc: support-copilot/overview -->

## Overview

Support Copilot helps support agents work through customer tickets. Paste a ticket and it proposes a summary, a category, a priority and suggested next steps. An agent reviews the result, and nothing is saved until the agent approves it.

<!-- id: p2, doc: support-copilot/analyzing -->

## Analyzing a ticket

Paste the ticket text (at least 10 characters) and click Analyze. The analysis streams in as it is written. It includes a summary, a category (billing, bug, account, feature request or other), a priority (low, medium, high or urgent) with the reason for it, the customer sentiment, and suggested actions for the agent. Click Cancel to stop; the model call is stopped too.

<!-- id: p3, doc: support-copilot/priority -->

## Priority levels

Urgent: an outage, data loss caused by the platform, a security issue, or payments blocked for many customers. High: a core feature broken for one customer, payments blocked for that customer, data the customer deleted by mistake, or an angry customer at risk of leaving. Medium: a problem with a workaround, a wrong or duplicate charge, or a billing question with a deadline. Low: questions, feature requests and cosmetic issues. Tone alone never raises the priority, and a working workaround caps it at medium.

<!-- id: p4, doc: support-copilot/saving -->

## Saving a ticket

After an analysis, the model proposes saving the ticket and shows what it will store. Nothing is saved until the agent clicks Approve and save. Reject discards the proposal. Saved tickets appear in the Saved tickets list.

<!-- id: p5, doc: support-copilot/help-chat -->

## Help chat

The help chat answers questions from the help center only. Each answer cites the sections it used, and clicking a citation shows that section. If no section covers a question, the chat says so and suggests contacting support.

<!-- id: p6, doc: support-copilot/data-and-privacy -->

## Data and privacy

Saved tickets are stored in Postgres. Proposals waiting for approval are kept in the server memory, so they are lost if the server restarts. Ticket text and help-chat questions are sent to the Anthropic API to be analyzed. There are no user accounts or sign-in yet, so anyone who can reach the app can analyze tickets and see saved tickets.

<!-- id: p7, doc: support-copilot/usage-and-cost -->

## Usage and cost

Each analysis reports the model used, the input and output tokens, the latency, and the estimated cost. The server logs the same numbers, and sends them to Langfuse when tracing is configured.

<!-- id: p8, doc: support-copilot/running-locally -->

## Running locally

Start Postgres with docker compose up -d, then set ANTHROPIC_API_KEY in api/.env (or sign in with the ant CLI). Start the API on port 3000 and the web app on port 4200. Triage quality is checked with npm run eval against 28 labelled tickets; the retrieval and answer evals run with npm run eval:retrieval and npm run eval:answers.
