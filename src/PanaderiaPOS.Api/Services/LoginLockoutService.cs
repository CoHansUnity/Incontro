using System.Collections.Concurrent;

namespace PanaderiaPOS.Api.Services;

/// <summary>
/// Tracks consecutive failed PIN login attempts per IP and applies a temporary lockout.
/// </summary>
public sealed class LoginLockoutService
{
    private sealed class AttemptState
    {
        public int ConsecutiveFailures { get; set; }
        public DateTimeOffset? LockedUntilUtc { get; set; }
    }

    private readonly ConcurrentDictionary<string, AttemptState> _attempts = new();
    private readonly int _maxFailures;
    private readonly TimeSpan _lockoutDuration;

    public LoginLockoutService(IConfiguration configuration)
    {
        _maxFailures = configuration.GetValue("Security:MaxConsecutiveFailedLogins", 5);
        int lockoutMinutes = configuration.GetValue("Security:LockoutMinutes", 5);
        _lockoutDuration = TimeSpan.FromMinutes(lockoutMinutes);
    }

    public bool IsLockedOut(string ipAddress, out TimeSpan remaining)
    {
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
        AttemptState state = _attempts.GetOrAdd(ipAddress, _ => new AttemptState());
        lock (state)
        {
            state.ConsecutiveFailures++;
            if (state.ConsecutiveFailures >= _maxFailures)
            {
                state.LockedUntilUtc = DateTimeOffset.UtcNow.Add(_lockoutDuration);
            }
        }
    }

    public void Reset(string ipAddress)
    {
        _attempts.TryRemove(ipAddress, out _);
    }
}
