<?php

namespace App\Rules;

use App\Support\BiteIntakeContract;
use Closure;
use Illuminate\Contracts\Validation\ValidationRule;
use Stringable;

class MultiOptionRule implements ValidationRule, Stringable
{
    /** @var list<string> */
    private array $allowedKeys;

    /** @var array<string, int> */
    private array $allowedSet;

    /**
     * @param list<string> $allowedKeys
     */
    public function __construct(array $allowedKeys)
    {
        $this->allowedKeys = array_values(array_unique($allowedKeys));
        $this->allowedSet = array_flip($this->allowedKeys);
    }

    public function validate(string $attribute, mixed $value, Closure $fail): void
    {
        if ($value === null || $value === '') {
            return;
        }

        $values = BiteIntakeContract::parseMultiValue($value);
        if ($values === []) {
            $fail("The selected {$attribute} is invalid.");
            return;
        }

        foreach ($values as $item) {
            if (! isset($this->allowedSet[$item])) {
                $fail("The selected {$attribute} is invalid.");
                return;
            }
        }
    }

    public function __toString(): string
    {
        return 'in:'.implode(',', $this->allowedKeys);
    }
}
