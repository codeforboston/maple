import { createVectorIndexer } from "../search/createVectorIndexer"
import { transcriptSegmentVectorConfig } from "../search/vectorConfigs"

export const syncTranscriptSegmentToVectorIndex = createVectorIndexer(
  transcriptSegmentVectorConfig
)
