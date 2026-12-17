export const SOURCE_SQL=`
WITH ranked AS (
 SELECT CASE realm WHEN 'N''Zoth' THEN 'nzoth' WHEN 'Y''Shaarj' THEN 'yshaarj' WHEN 'C''Thun' THEN 'cthun' END AS realm_id,
 observed_at, json_extract(payload_json,'$.population') AS online,
 ROW_NUMBER() OVER(PARTITION BY realm,substr(observed_at,1,16) ORDER BY observed_at DESC,id DESC) AS rn
 FROM metric_events INDEXED BY idx_metric_observed
 WHERE observed_at>=? AND observed_at<? AND realm IN ('N''Zoth','Y''Shaarj','C''Thun')
 AND type='server_info' AND json_valid(payload_json)
 AND json_extract(payload_json,'$.valid')=1 AND json_type(payload_json,'$.population')='integer'
 AND json_extract(payload_json,'$.population')>=0
)
SELECT realm_id,observed_at,online FROM ranked WHERE rn=1 ORDER BY observed_at,realm_id`;
export const INSERT_SQL=`
INSERT OR IGNORE INTO readings(realm,timestamp_ms,online,source)
SELECT json_extract(j.value,'$.realm'),json_extract(j.value,'$.t'),json_extract(j.value,'$.online'),'in-game .server info'
FROM json_each(?) j
WHERE NOT EXISTS (
 SELECT 1 FROM readings r WHERE r.realm=json_extract(j.value,'$.realm')
 AND r.timestamp_ms>=json_extract(j.value,'$.minute')
 AND r.timestamp_ms<json_extract(j.value,'$.minute')+60000
)`;
