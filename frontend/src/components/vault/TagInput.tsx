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

/** 将包含逗号/分号/中文逗号的字符串拆分为多个标签 */
function splitTagInput(input: string): string[] {
  return input
    .split(/[,，;；]/)
    .map((t) => t.trim())
    .filter((t) => t.length > 0);
}

export function TagInput({ value, onChange, label = '标签' }: TagInputProps) {
  const { tags: existingTags } = useVaultStore();
  const [inputValue, setInputValue] = useState('');
  const valueRef = useRef(value);
  valueRef.current = value;

  const handleAdd = (newTags: string[]) => {
    // 支持逗号/分号分隔：将每个标签再拆分
    const expanded = newTags.flatMap((t) => splitTagInput(t));
    // 去重、去空
    const seen = new Set<string>();
    const clean = expanded.filter((t) => {
      if (seen.has(t)) return false;
      seen.add(t);
      return true;
    });
    onChange(clean);
  };

  // 失焦时自动将输入框中的文本添加为标签
  const handleBlur = () => {
    if (inputValue.trim()) {
      const newTags = splitTagInput(inputValue);
      const existing = valueRef.current;
      const toAdd = newTags.filter((t) => !existing.includes(t));
      if (toAdd.length > 0) {
        handleAdd([...existing, ...toAdd]);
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
        <TextField {...params} label={label} placeholder="输入标签后回车，逗号分隔多个" />
      )}
      sx={{ '& .MuiChip-root': { borderRadius: 1.5 } }}
    />
  );
}