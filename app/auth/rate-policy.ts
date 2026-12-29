export const budget = {
  password: [10, 60, 900],
  delivery: [4, 25, 900],
  verify: [12, 60, 900],
} as const;

export const increment = `
for i, key in ipairs(KEYS) do
  if tonumber(redis.call("GET", key) or "0") >= tonumber(ARGV[i]) then
    return 0
  end
end
for _, key in ipairs(KEYS) do
  if redis.call("INCR", key) == 1 then
    redis.call("EXPIRE", key, tonumber(ARGV[#ARGV]))
  end
end
return 1
`;
