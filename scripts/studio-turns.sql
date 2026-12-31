-- Apply before deploying Core and workers. Existing events remain unlinked.
ALTER TABLE inbound_events ADD COLUMN IF NOT EXISTS studio_demand_id uuid;
CREATE INDEX IF NOT EXISTS studio_inbound_reply ON inbound_events(reply_message_id) WHERE reply_message_id IS NOT NULL;
