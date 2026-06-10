import { Box, Chip, Typography } from '@mui/material';
import { LocalOffer } from '@mui/icons-material';
import { useVaultStore } from '../../stores/vaultStore';

export function TagChips() {
  const { tags, tagsLoading, selectedTag, setSelectedTag } = useVaultStore();

  if (tagsLoading || tags.length === 0) return null;

  return (
    <Box sx={{ display: 'flex', alignItems: 'center', gap: 1, flexWrap: 'wrap' }}>
      <LocalOffer fontSize="small" color="action" />
      <Typography variant="caption" color="text.secondary" sx={{ mr: 0.5 }}>
        标签:
      </Typography>
      {tags.map((tag) => (
        <Chip
          key={tag}
          label={tag}
          size="small"
          variant={selectedTag === tag ? 'filled' : 'outlined'}
          color={selectedTag === tag ? 'primary' : 'default'}
          onClick={() => setSelectedTag(selectedTag === tag ? null : tag)}
          sx={{ borderRadius: 2, cursor: 'pointer' }}
        />
      ))}
      {selectedTag && (
        <Chip
          label="清除筛选"
          size="small"
          variant="outlined"
          color="error"
          onClick={() => setSelectedTag(null)}
          sx={{ borderRadius: 2, cursor: 'pointer' }}
        />
      )}
    </Box>
  );
}