using System.Collections.Concurrent;

namespace PanaderiaPOS.Api.Services;

/// <summary>
/// Tracks consecutive failed login attempts per IP and enforces a global circuit breaker against distributed brute-force.
/// </summary>
public sealed class LoginLockoutService
{
    private sealed class AttemptState
    {
        public int ConsecutiveFailures { get; set; }
        public DateTimeOffset? LockedUntilUtc { get; set; }
    }

    private readonly ConcurrentDictionary<string, AttemptState> _attempts = new();
    private readonly Queue<DateTimeOffset> _globalFailureWindow = new();
    private readonly object _globalLock = new();
    private DateTimeOffset? _globalCircuitOpenUntilUtc;

    private readonly int _maxFailures;
    private readonly TimeSpan _lockoutDuration;
    private readonly int _globalCircuitThreshold;
    private readonly TimeSpan _globalCircuitWindow;
    private readonly TimeSpan _globalCircuitDuration;

    public LoginLockoutService(IConfiguration configuration)
    {
        _maxFailures = configuration.GetValue("Security:MaxConsecutiveFailedLogins", 5);
        int lockoutMinutes = configuration.GetValue("Security:LockoutMinutes", 5);
        _lockoutDuration = TimeSpan.FromMinutes(lockoutMinutes);

        _globalCircuitThreshold = configuration.GetValue("Security:GlobalCircuitBreakerThreshold", 15);
        _globalCircuitWindow = TimeSpan.FromMinutes(configuration.GetValue("Security:GlobalCircuitBreakerWindowMinutes", 5));
        _globalCircuitDuration = TimeSpan.FromMinutes(configuration.GetValue("Security:GlobalCircuitBreakerDurationMinutes", 15));
    }

    public bool IsLockedOut(string ipAddress, out TimeSpan remaining, out bool isGlobalCircuitBreaker)
    {
        DateTimeOffset now = DateTimeOffset.UtcNow;

        lock (_globalLock)
        {
            if (_globalCircuitOpenUntilUtc is { } globalUntil)
            {
                if (globalUntil > now)
                {
                    remaining = globalUntil - now;
                    isGlobalCircuitBreaker = true;
                    return true;
                }

                _globalCircuitOpenUntilUtc = null;
                _globalFailureWindow.Clear();
            }
        }

        if (_attempts.TryGetValue(ipAddress, out AttemptState? state) && state.LockedUntilUtc is { } until)
        {
            if (until > now)
            {
                remaining = until - now;
                isGlobalCircuitBreaker = false;
                return true;
            }

            state.LockedUntilUtc = null;
            state.ConsecutiveFailures = 0;
        }

        remaining = TimeSpan.Zero;
        isGlobalCircuitBreaker = false;
        return false;
    }

    public void RegisterFailure(string ipAddress)
    {
        DateTimeOffset now = DateTimeOffset.UtcNow;

        AttemptState state = _attempts.GetOrAdd(ipAddress, _ => new AttemptState());
        lock (state)
        {
            state.ConsecutiveFailures++;
            if (state.ConsecutiveFailures >= _maxFailures)
            {
                state.LockedUntilUtc = now.Add(_lockoutDuration);
            }
        }

        lock (_globalLock)
        {
            DateTimeOffset cutoff = now - _globalCircuitWindow;
            while (_globalFailureWindow.Count > 0 && _globalFailureWindow.Peek() < cutoff)
            {
                _globalFailureWindow.Dequeue();
            }

            _globalFailureWindow.Enqueue(now);
            if (_globalFailureWindow.Count > _globalCircuitThreshold)
            {
                _globalCircuitOpenUntilUtc = now.Add(_globalCircuitDuration);
            }
        }
    }

    public void Reset(string ipAddress)
    {
        _attempts.TryRemove(ipAddress, out _);
    }
}
