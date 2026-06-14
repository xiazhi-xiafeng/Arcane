import { useState, useRef } from 'react';
import {
  Chip, TextField, Autocomplete,
} from '@mui/material';
import { useVaultStore } from '../../stores/vaultStore';

interface TagInputProps {
  value: string[];
  onChange: (tags: string[]) => void;
  label?: string;
}

export function TagInput({ value, onChange, label = '标签' }: TagInputProps) {
  const { tags: existingTags } = useVaultStore();
  const [inputValue, setInputValue] = useState('');
  const valueRef = useRef(value);
  valueRef.current = value;

  const handleAdd = (newTags: string[]) => {
    // 去重、去空
    const clean = newTags
      .map((t) => t.trim())
      .filter((t) => t.length > 0);
    onChange(clean);
  };

  // 失焦时自动将输入框中的文本添加为标签
  const handleBlur = () => {
    if (inputValue.trim()) {
      const newTag = inputValue.trim();
      if (!valueRef.current.includes(newTag)) {
        handleAdd([...valueRef.current, newTag]);
      }
      setInputValue('');
    }
  };

  return (
    <Autocomplete
      multiple
      freeSolo
      size="small"
      options={existingTags.filter((t) => !value.includes(t))}
      value={value}
      inputValue={inputValue}
      onInputChange={(_, val) => setInputValue(val)}
      onChange={(_, newValue) => handleAdd(newValue as string[])}
      onBlur={handleBlur}
      renderTags={(tagValue, getTagProps) =>
        tagValue.map((option, index) => (
          <Chip
            label={option}
            size="small"
            {...getTagProps({ index })}
            key={option}
          />
        ))
      }
      renderInput={(params) => (
        <TextField {...params} label={label} placeholder="输入标签后回车" />
      )}
      sx={{ '& .MuiChip-root': { borderRadius: 1.5 } }}
    />
  );
}