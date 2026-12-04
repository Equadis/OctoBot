CREATE TABLE IF NOT EXISTS world_chat_health (
  realm TEXT NOT NULL,
  source TEXT NOT NULL,
  reported_ms INTEGER NOT NULL,
  channel_joined INTEGER NOT NULL,
  join_failed INTEGER NOT NULL,
  last_packet_ms INTEGER,
  last_message_upload_ms INTEGER,
  upload_failed INTEGER NOT NULL,
  PRIMARY KEY (realm, source)
);
