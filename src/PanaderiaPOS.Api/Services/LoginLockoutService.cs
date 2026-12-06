using System.Collections.Concurrent;

namespace PanaderiaPOS.Api.Services;

/// <summary>
/// Tracks consecutive failed login attempts per IP and enforces a global sliding-window circuit breaker.
/// </summary>
public sealed class LoginLockoutService
{
    private sealed class AttemptState
    {
        public int ConsecutiveFailures { get; set; }
        public DateTimeOffset? LockedUntilUtc { get; set; }
    }

    private readonly ConcurrentDictionary<string, AttemptState> _attempts = new();
    private readonly Queue<DateTimeOffset> _globalFailures = new();
    private readonly object _globalLock = new();
    private DateTimeOffset? _globalLockedUntilUtc;

    private readonly int _maxFailures;
    private readonly TimeSpan _lockoutDuration;
    private readonly int _circuitMaxFailures;
    private readonly TimeSpan _circuitWindow;
    private readonly TimeSpan _circuitLockout;

    public LoginLockoutService(IConfiguration configuration)
    {
        _maxFailures = configuration.GetValue("Security:MaxConsecutiveFailedLogins", 5);
        _lockoutDuration = TimeSpan.FromMinutes(configuration.GetValue("Security:LockoutMinutes", 5));
        _circuitMaxFailures = configuration.GetValue("Security:CircuitBreakerMaxFailures", 15);
        _circuitWindow = TimeSpan.FromMinutes(configuration.GetValue("Security:CircuitBreakerWindowMinutes", 5));
        _circuitLockout = TimeSpan.FromMinutes(configuration.GetValue("Security:CircuitBreakerLockoutMinutes", 15));
    }

    public bool IsLockedOut(string ipAddress, out TimeSpan remaining)
    {
        lock (_globalLock)
        {
            if (_globalLockedUntilUtc is { } globalUntil)
            {
                if (globalUntil > DateTimeOffset.UtcNow)
                {
                    remaining = globalUntil - DateTimeOffset.UtcNow;
                    return true;
                }

                _globalLockedUntilUtc = null;
                _globalFailures.Clear();
            }
        }

        if (_attempts.TryGetValue(ipAddress, out AttemptState? state) && state.LockedUntilUtc is { } until)
        {
            if (until > DateTimeOffset.UtcNow)
            {
                remaining = until - DateTimeOffset.UtcNow;
                return true;
            }

            state.LockedUntilUtc = null;
            state.ConsecutiveFailures = 0;
        }

        remaining = TimeSpan.Zero;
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
            _globalFailures.Enqueue(now);
            DateTimeOffset cutoff = now - _circuitWindow;
            while (_globalFailures.Count > 0 && _globalFailures.Peek() < cutoff)
            {
                _globalFailures.Dequeue();
            }

            if (_globalFailures.Count >= _circuitMaxFailures)
            {
                _globalLockedUntilUtc = now.Add(_circuitLockout);
            }
        }
    }

    public void Reset(string ipAddress)
    {
        _attempts.TryRemove(ipAddress, out _);
    }
}
